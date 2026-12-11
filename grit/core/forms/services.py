import re
from datetime import datetime
from django.core.exceptions import (
    NON_FIELD_ERRORS,
    ImproperlyConfigured,
    PermissionDenied,
    ValidationError,
)
from django.core.paginator import Paginator
from django.db import transaction
from django.db.models import Max
from django.utils import timezone
from grit.core.db.models.form import Answer, Form, FormResponse, Item, Question


class FormClosedError(ValueError):
    pass


class InvalidResponseError(ValueError):
    def __init__(self, errors):
        self.errors = errors
        super().__init__(f"Invalid answers: {errors}")


class InvalidItemError(ValueError):
    def __init__(self, errors):
        self.errors = errors
        super().__init__(f"Invalid item: {errors}")


@transaction.atomic
def save_response(form, user, answers, partial=False):
    _require_user(user)
    if not (form.is_published and form.is_accepting_responses):
        raise FormClosedError(f"Form {form.pk} is not accepting responses.")
    cleaned = _clean_answers(form, answers, partial)
    response, created = FormResponse.objects.select_for_update().get_or_create(
        form=form, owner=user, defaults={"form_revision": form.revision},
    )
    if not created:
        response.last_submitted_at = timezone.now()
        response.form_revision = form.revision
        response.save(update_fields=["last_submitted_at", "form_revision", "updated_at"])
        response.answers.all().delete()
    rows = []
    for question, values in cleaned.items():
        is_file = question.kind == Question.Kind.FILE_UPLOAD
        rows.append(Answer(
            response=response,
            question=question,
            text_answers=[] if is_file else values,
            file_upload_answers=values if is_file else [],
            owner=response.owner,
        ))
    Answer.objects.bulk_create(rows)
    return response


def load_response(form, user):
    _require_user(user)
    response = (
        FormResponse.objects.filter(form=form, owner=user)
        .prefetch_related("answers")
        .first()
    )
    if response is None:
        return None
    return _serialize_response(response)


def load_response_page(form, page=None):
    form_data = serialize_form(form)
    responses = (
        form.responses.select_related("owner")
        .prefetch_related("answers")
        .order_by("-created_at", "-pk")
    )
    current = Paginator(responses, per_page=1).get_page(page)
    row = next(iter(current), None)
    response = None
    if row is not None:
        response = _serialize_response(row)
        response["respondent_email"] = row.owner.email if row.owner else None
        response["status"] = response_status(form_data, response)
    return {
        "form": form_data,
        "total": current.paginator.count,
        "page": current.number,
        "response": response,
    }


def response_status(form_data, response):
    answered = set(response["answers"]) if response else set()
    if not answered:
        return "not_started"
    required = {
        question["question_id"]
        for item in form_data["items"]
        for question in item["questions"]
        if question["required"]
    }
    return "completed" if required <= answered else "in_progress"


def serialize_form(form):
    return {
        "form_id": str(form.pk),
        "title": form.title,
        "description": form.description,
        "revision": form.revision,
        "items": [
            {
                "item_id": str(item.pk),
                "kind": item.kind,
                "title": item.title,
                "description": item.description,
                "config": item.config,
                "questions": [
                    {
                        "question_id": str(question.pk),
                        "kind": question.kind,
                        "required": question.required,
                        "config": question.config,
                    }
                    for question in item.questions.all()
                ],
            }
            for item in form.items.prefetch_related("questions")
        ],
    }


@transaction.atomic
def create_item(form, data):
    _lock(form)
    last = form.items.aggregate(last=Max("position"))["last"]
    item = Item(form=form, owner=form.owner, position=0 if last is None else last + 1)
    questions, removed = _clean_item(item, data, creating=True)
    _save_item(item, questions, removed)
    form.bump_revision()
    return item


@transaction.atomic
def update_item(form, item_id, data):
    _lock(form)
    item = form.items.get(pk=item_id)
    questions, removed = _clean_item(item, data, creating=False)
    _save_item(item, questions, removed)
    form.bump_revision()
    return item


@transaction.atomic
def delete_item(form, item_id):
    _lock(form)
    form.items.get(pk=item_id).delete()
    form.bump_revision()


@transaction.atomic
def move_item(form, item_id, index):
    _lock(form)
    item = form.items.get(pk=item_id)
    order = list(form.items.exclude(pk=item.pk))
    if not isinstance(index, int) or isinstance(index, bool) or not 0 <= index <= len(order):
        raise InvalidItemError({"index": [f"index must be a whole number from 0 to {len(order)}."]})
    order.insert(index, item)
    changed = []
    for position, each in enumerate(order):
        if each.position != position:
            each.position = position
            changed.append(each)
    Item.objects.bulk_update(changed, ["position"])
    form.bump_revision()
    return item


def _require_user(user):
    if user is None or not user.is_authenticated:
        raise PermissionDenied("Sign in to answer this form.")


def _serialize_response(response):
    return {
        "response_id": str(response.pk),
        "form_id": str(response.form_id),
        "create_time": response.created_at,
        "last_submitted_time": response.last_submitted_at,
        "form_revision": response.form_revision,
        "answers": {
            str(answer.question_id): _serialize_answer(answer)
            for answer in response.answers.all()
        },
    }


def _serialize_answer(answer):
    question_id = str(answer.question_id)
    if answer.file_upload_answers:
        return {
            "question_id": question_id,
            "file_upload_answers": {"answers": answer.file_upload_answers},
        }
    return {
        "question_id": question_id,
        "text_answers": {"answers": [{"value": value} for value in answer.text_answers]},
    }


def _clean_answers(form, answers, partial=False):
    if not isinstance(answers, dict):
        raise InvalidResponseError(
            {NON_FIELD_ERRORS: ["Answers must be an object keyed by question id."]}
        )
    questions = {
        str(question.pk): question
        for question in Question.objects.filter(item__form=form).select_related("item")
    }
    errors, cleaned = {}, {}
    for question_id, raw in answers.items():
        question_id = str(question_id)
        question = questions.get(question_id)
        if question is None:
            errors[question_id] = ["This question is not part of the form."]
            continue
        try:
            values = _clean_answer(question, raw)
        except ValidationError as error:
            errors[question_id] = error.messages
            continue
        if values:
            cleaned[question] = values
    for question_id, question in questions.items():
        if question.required and not partial and question not in cleaned and question_id not in errors:
            errors[question_id] = ["This question is required."]
    if errors:
        raise InvalidResponseError(errors)
    return cleaned
_ANSWER_KEYS = {"question_id", "text_answers", "file_upload_answers"}
_FILE_KEYS = {"file_id", "file_name", "mime_type"}


def _clean_answer(question, raw):
    _check_stored_config(question)
    if not isinstance(raw, dict):
        raise ValidationError("An answer must be an object.")
    unknown = sorted(map(str, set(raw) - _ANSWER_KEYS))
    if unknown:
        raise ValidationError(f"Unknown answer key(s): {', '.join(unknown)}.")
    if "question_id" in raw and str(raw["question_id"]) != str(question.pk):
        raise ValidationError("question_id does not match the key it is under.")
    is_file = question.kind == Question.Kind.FILE_UPLOAD
    expected = "file_upload_answers" if is_file else "text_answers"
    unexpected = "text_answers" if is_file else "file_upload_answers"
    if unexpected in raw:
        raise ValidationError(f"This question takes {expected}, not {unexpected}.")
    entries = _unwrap(raw.get(expected), expected)
    if is_file:
        return _clean_files(question, entries)
    values = [value for value in map(_text_value, entries) if value.strip()]
    if not values:
        return []
    return _TEXT_CLEANERS[question.kind](question, values)


def _check_stored_config(question):
    try:
        question.validate_config()
        if question.kind == Question.Kind.ROW:
            if question.item.kind != Item.Kind.QUESTION_GROUP:
                raise ValidationError("A row question must belong to a question group.")
            question.item.validate_config()
    except ValidationError as error:
        raise ImproperlyConfigured(
            f"Question {question.pk} has an invalid config: {'; '.join(error.messages)}"
        ) from error


def _unwrap(container, name):
    if container is None:
        return []
    if (not isinstance(container, dict) or set(container) != {"answers"}
            or not isinstance(container["answers"], list)):
        raise ValidationError(f'{name} must look like {{"answers": [...]}}.')
    return container["answers"]


def _text_value(entry):
    if not isinstance(entry, dict) or set(entry) != {"value"} or not isinstance(entry["value"], str):
        raise ValidationError('Each text answer must look like {"value": "..."}.')
    return entry["value"]


def _clean_files(question, entries):
    files = []
    for entry in entries:
        if (not isinstance(entry, dict) or set(entry) != _FILE_KEYS
                or not all(isinstance(entry[key], str) and entry[key].strip() for key in _FILE_KEYS)):
            raise ValidationError("Each file needs a non-blank file_id, file_name and mime_type.")
        files.append(dict(entry))
    file_ids = [file["file_id"] for file in files]
    if len(set(file_ids)) != len(file_ids):
        raise ValidationError("The same file is listed more than once.")
    max_files = question.config.get("max_files")
    if max_files is not None and len(files) > max_files:
        raise ValidationError(f"Upload at most {max_files} file(s).")
    return files


def _single(values):
    if len(values) != 1:
        raise ValidationError("Only one answer is allowed.")
    return values[0]


def _whole_number(value, low, high):
    try:
        number = int(value)
    except ValueError:
        raise ValidationError(f"'{value}' is not a whole number.") from None
    if not low <= number <= high:
        raise ValidationError(f"Pick a number from {low} to {high}.")
    return str(number)


def _clean_choice(config, values):
    allowed = {option["value"] for option in config["options"] if not option.get("is_other")}
    has_other = any(option.get("is_other") for option in config["options"])
    if config["type"] == "checkbox":
        if len(set(values)) != len(values):
            raise ValidationError("An option is selected more than once.")
    else:
        _single(values)
    others = [value for value in values if value not in allowed]
    if others and not has_other:
        raise ValidationError(f"'{others[0]}' is not one of the options.")
    if len(others) > 1:
        raise ValidationError("Only one 'Other' answer is allowed.")
    return values


def _clean_choice_answer(question, values):
    return _clean_choice(question.config, values)


def _clean_row_answer(question, values):
    return _clean_choice(question.item.config["grid"]["columns"], values)


def _clean_text_answer(question, values):
    value = _single(values)
    if not question.config.get("paragraph") and "\n" in value:
        raise ValidationError("A short answer must be a single line.")
    return [value]


def _clean_scale_answer(question, values):
    return [_whole_number(_single(values), question.config["low"], question.config["high"])]


def _clean_rating_answer(question, values):
    return [_whole_number(_single(values), 1, question.config["rating_scale_level"])]


def _clean_date_answer(question, values):
    value = _single(values)
    include_year = question.config.get("include_year", False)
    include_time = question.config.get("include_time", False)
    layout = ("YYYY-" if include_year else "") + "MM-DD" + (" HH:MM" if include_time else "")
    if not re.fullmatch(re.sub("[YMDH]", "[0-9]", layout), value):
        raise ValidationError(f"Enter the date as {layout}.")
    try:
        datetime.strptime(
            value if include_year else f"2000-{value}",
            "%Y-%m-%d" + (" %H:%M" if include_time else ""),
        )
    except ValueError:
        raise ValidationError(f"'{value}' is not a real date.") from None
    return [value]


def _clean_time_answer(question, values):
    value = _single(values)
    duration = question.config.get("duration", False)
    match = re.fullmatch(r"([0-9]{2}):([0-9]{2})", value)
    if not match or int(match[2]) > 59 or (not duration and int(match[1]) > 23):
        raise ValidationError(f"Enter the {'duration' if duration else 'time'} as HH:MM.")
    return [value]
_TEXT_CLEANERS = {
    Question.Kind.CHOICE: _clean_choice_answer,
    Question.Kind.TEXT: _clean_text_answer,
    Question.Kind.SCALE: _clean_scale_answer,
    Question.Kind.DATE: _clean_date_answer,
    Question.Kind.TIME: _clean_time_answer,
    Question.Kind.RATING: _clean_rating_answer,
    Question.Kind.ROW: _clean_row_answer,
}
_ITEM_KEYS = {"kind", "title", "description", "config", "questions"}
_QUESTION_KEYS = {"kind", "required", "config"}
_KIND_IS_FIXED = "The kind can't be changed; delete the item and add a new one."


def _lock(form):
    Form.objects.select_for_update().get(pk=form.pk)


def _clean_item(item, data, creating):
    if not isinstance(data, dict):
        raise InvalidItemError({NON_FIELD_ERRORS: ["An item must be an object."]})
    allowed = _ITEM_KEYS if creating else _ITEM_KEYS | {"item_id"}
    unknown = sorted(map(str, set(data) - allowed))
    if unknown:
        raise InvalidItemError({NON_FIELD_ERRORS: [f"Unknown item key(s): {', '.join(unknown)}."]})
    errors = {}
    if creating:
        if data.get("kind") not in Item.Kind.values:
            raise InvalidItemError({"kind": [f"kind must be one of: {', '.join(Item.Kind.values)}."]})
        item.kind = data["kind"]
    elif data.get("kind", item.kind) != item.kind:
        errors["kind"] = [_KIND_IS_FIXED]
    if str(data.get("item_id", item.pk)) != str(item.pk):
        errors["item_id"] = ["item_id does not match the item being changed."]
    for field in ("title", "description"):
        if field not in data:
            continue
        if isinstance(data[field], str):
            setattr(item, field, data[field])
        else:
            errors[field] = [f"{field} must be a string."]
    if "config" in data:
        item.config = data["config"]
    _full_clean(item, errors)
    questions, removed = None, []
    if creating or "questions" in data:
        questions, removed = _clean_questions(item, data.get("questions", []), creating, errors)
    if errors:
        raise InvalidItemError(errors)
    return questions, removed


def _clean_questions(item, entries, creating, errors):
    if not isinstance(entries, list):
        errors["questions"] = ["questions must be a list."]
        return [], []
    existing = {} if creating else {str(question.pk): question for question in item.questions.all()}
    allowed = _QUESTION_KEYS if creating else _QUESTION_KEYS | {"question_id"}
    problems, claimed, questions = {}, set(), []
    for index, entry in enumerate(entries):
        question = _clean_question(item, entry, f"questions.{index}", existing, allowed, claimed, problems)
        if question is not None:
            question.position = index
            questions.append(question)
    if not problems:
        _check_fit(item.kind, [question.kind for question in questions], problems)
    errors.update(problems)
    removed = [question for pk, question in existing.items() if pk not in claimed]
    return questions, removed


def _clean_question(item, entry, at, existing, allowed, claimed, errors):
    if not isinstance(entry, dict):
        errors[at] = ["A question must be an object."]
        return None
    unknown = sorted(map(str, set(entry) - allowed))
    if unknown:
        errors[at] = [f"Unknown question key(s): {', '.join(unknown)}."]
        return None
    if "question_id" in entry:
        question_id = str(entry["question_id"])
        question = existing.get(question_id)
        if question is None:
            errors[f"{at}.question_id"] = ["This question is not part of the item."]
            return None
        if question_id in claimed:
            errors[f"{at}.question_id"] = ["This question is listed more than once."]
            return None
        claimed.add(question_id)
        if entry.get("kind", question.kind) != question.kind:
            errors[f"{at}.kind"] = [_KIND_IS_FIXED]
            return None
    elif entry.get("kind") not in Question.Kind.values:
        errors[f"{at}.kind"] = [f"kind must be one of: {', '.join(Question.Kind.values)}."]
        return None
    else:
        question = Question(kind=entry["kind"], owner=item.owner)
    if "required" in entry:
        if isinstance(entry["required"], bool):
            question.required = entry["required"]
        else:
            errors[f"{at}.required"] = ["required must be true or false."]
    if "config" in entry:
        question.config = entry["config"]
    _full_clean(question, errors, prefix=f"{at}.", exclude=["item"])
    return question


def _check_fit(item_kind, question_kinds, errors):
    rows = question_kinds.count(Question.Kind.ROW)
    if item_kind == Item.Kind.QUESTION:
        if len(question_kinds) != 1 or rows:
            errors["questions"] = ["A question item needs exactly one question, and not a row."]
    elif item_kind == Item.Kind.QUESTION_GROUP:
        if not question_kinds or rows != len(question_kinds):
            errors["questions"] = ["A question group needs at least one question, all of them rows."]
    elif question_kinds:
        errors["questions"] = [f"A {item_kind} item cannot hold questions."]


def _full_clean(instance, errors, prefix="", exclude=None):
    try:
        instance.full_clean(exclude=exclude)
    except ValidationError as error:
        for field, messages in error.message_dict.items():
            errors.setdefault(f"{prefix}{field}", []).extend(messages)


def _save_item(item, questions, removed):
    item.save()
    for question in removed:
        question.delete()
    for question in questions or []:
        question.item = item
        question.save()
