from django.core.exceptions import ValidationError
from django.utils import timezone
from grit.auth.models import CustomUser
from grit.core.db.models import BaseModel
from grit.core.db import models


def _owner_field():
    return models.ForeignKey(
        CustomUser, on_delete=models.DO_NOTHING, blank=True, null=True,
        related_name="%(app_label)s_%(class)s_as_owner",
    )


class Form(BaseModel):
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    is_published = models.BooleanField(default=False)
    is_accepting_responses = models.BooleanField(default=False)
    revision = models.PositiveIntegerField(default=1)
    owner = _owner_field()

    def bump_revision(self):
        Form.objects.filter(pk=self.pk).update(revision=models.F("revision") + 1)
        self.refresh_from_db(fields=["revision"])

    def clean(self):
        super().clean()
        if self.is_accepting_responses and not self.is_published:
            raise ValidationError(
                {"is_accepting_responses": "An unpublished form cannot accept responses."}
            )


class FormResponse(BaseModel):
    form = models.ForeignKey(
        Form, related_name="responses", on_delete=models.CASCADE
    )
    last_submitted_at = models.DateTimeField(default=timezone.now)
    form_revision = models.PositiveIntegerField()
    owner = _owner_field()

    class Meta(BaseModel.Meta):
        constraints = [
            models.UniqueConstraint(
                fields=["form", "owner"], name="core_formresponse_one_per_owner"
            ),
        ]


class Item(BaseModel):
    class Kind(models.TextChoices):
        QUESTION = "question"
        QUESTION_GROUP = "question_group"
        PAGE_BREAK = "page_break"
        TEXT = "text"
        IMAGE = "image"
        VIDEO = "video"
    form = models.ForeignKey(
        Form, related_name="items", on_delete=models.CASCADE
    )
    kind = models.CharField(max_length=20, choices=Kind.choices)
    title = models.CharField(max_length=255, blank=True)
    description = models.TextField(blank=True)
    position = models.PositiveIntegerField(default=0)
    config = models.JSONField(default=dict, blank=True)
    owner = _owner_field()

    class Meta(BaseModel.Meta):
        ordering = ["position", "created_at"]

    def validate_config(self):
        _validate_config(_ITEM_CONFIG_CHECKERS, self.kind, self.config)

    def clean(self):
        super().clean()
        self.validate_config()
        if not self._state.adding:
            _check_placement(self.kind, list(self.questions.values_list("kind", flat=True)))


class Question(BaseModel):
    class Kind(models.TextChoices):
        CHOICE = "choice"
        TEXT = "text"
        SCALE = "scale"
        DATE = "date"
        TIME = "time"
        FILE_UPLOAD = "file_upload"
        RATING = "rating"
        ROW = "row"
    item = models.ForeignKey(
        Item, related_name="questions", on_delete=models.CASCADE
    )
    kind = models.CharField(max_length=20, choices=Kind.choices)
    required = models.BooleanField(default=False)
    position = models.PositiveIntegerField(default=0)
    config = models.JSONField(default=dict, blank=True)
    owner = _owner_field()

    class Meta(BaseModel.Meta):
        ordering = ["position", "created_at"]

    def validate_config(self):
        _validate_config(_QUESTION_CONFIG_CHECKERS, self.kind, self.config)

    def clean(self):
        super().clean()
        self.validate_config()
        if self.item_id is not None:
            siblings = Question.objects.filter(item_id=self.item_id).exclude(pk=self.pk)
            _check_placement(self.item.kind, [*siblings.values_list("kind", flat=True), self.kind])


class Answer(BaseModel):
    response = models.ForeignKey(
        FormResponse, related_name="answers", on_delete=models.CASCADE
    )
    question = models.ForeignKey(
        Question, related_name="answers", on_delete=models.CASCADE
    )
    text_answers = models.JSONField(default=list, blank=True)
    file_upload_answers = models.JSONField(default=list, blank=True)
    owner = _owner_field()

    class Meta(BaseModel.Meta):
        constraints = [
            models.UniqueConstraint(
                fields=["response", "question"], name="core_answer_one_per_question"
            ),
        ]
_CHOICE_TYPES = ("radio", "checkbox", "drop_down")
_GRID_CHOICE_TYPES = ("radio", "checkbox")
_RATING_ICON_TYPES = ("star", "heart", "thumb_up")
_FILE_TYPES = (
    "any", "document", "presentation", "spreadsheet", "drawing",
    "pdf", "image", "video", "audio",
)
_ALIGNMENTS = ("left", "right", "center")
_MAX_MEDIA_WIDTH = 740
_TYPE_NAMES = {
    bool: "true or false", int: "a whole number", str: "a string",
    list: "a list", dict: "an object",
}


def _invalid(message):
    return ValidationError({"config": message})


def _is_type(value, expected):
    if expected is int:
        return isinstance(value, int) and not isinstance(value, bool)
    return isinstance(value, expected)


def _check_object(value, where, required=None, optional=None):
    required, optional = required or {}, optional or {}
    if not isinstance(value, dict):
        raise _invalid(f"{where} must be an object.")
    missing = sorted(set(required) - set(value))
    if missing:
        raise _invalid(f"{where} is missing {', '.join(missing)}.")
    unknown = sorted(map(str, set(value) - set(required) - set(optional)))
    if unknown:
        raise _invalid(f"{where} has unknown key(s): {', '.join(unknown)}.")
    for key, expected in {**required, **optional}.items():
        if key in value and not _is_type(value[key], expected):
            raise _invalid(f"{where}.{key} must be {_TYPE_NAMES[expected]}.")


def _check_text(value, where):
    if not value.strip():
        raise _invalid(f"{where} cannot be blank.")


def _check_one_of(value, choices, where):
    if value not in choices:
        raise _invalid(f"{where} must be one of: {', '.join(choices)}.")


def _check_media_properties(properties, where):
    _check_object(properties, where, optional={"alignment": str, "width": int})
    if "alignment" in properties:
        _check_one_of(properties["alignment"], _ALIGNMENTS, f"{where}.alignment")
    if not 0 <= properties.get("width", 0) <= _MAX_MEDIA_WIDTH:
        raise _invalid(f"{where}.width must be from 0 to {_MAX_MEDIA_WIDTH}.")


def _check_image(image, where):
    _check_object(
        image, where, required={"source_uri": str},
        optional={"alt_text": str, "properties": dict},
    )
    _check_text(image["source_uri"], f"{where}.source_uri")
    if "properties" in image:
        _check_media_properties(image["properties"], f"{where}.properties")


def _check_choice(config, where, types=_CHOICE_TYPES, allow_other=True):
    _check_object(
        config, where, required={"type": str, "options": list},
        optional={"shuffle": bool},
    )
    _check_one_of(config["type"], types, f"{where}.type")
    if not config["options"]:
        raise _invalid(f"{where}.options needs at least one option.")
    values, other_count = [], 0
    for index, option in enumerate(config["options"]):
        at = f"{where}.options[{index}]"
        _check_object(option, at, optional={"value": str, "is_other": bool, "image": dict})
        if "image" in option:
            _check_image(option["image"], f"{at}.image")
        if option.get("is_other"):
            if not allow_other or config["type"] == "drop_down":
                raise _invalid(f"{at}: an 'Other' option is not allowed here.")
            other_count += 1
        elif "value" not in option:
            raise _invalid(f"{at} is missing value.")
        else:
            _check_text(option["value"], f"{at}.value")
            values.append(option["value"])
    if other_count > 1:
        raise _invalid(f"{where}.options has more than one 'Other' option.")
    if len(set(values)) != len(values):
        raise _invalid(f"{where}.options has duplicate values.")


def _check_empty(config):
    _check_object(config, "config")


def _check_question_item(config):
    _check_object(config, "config", optional={"image": dict})
    if "image" in config:
        _check_image(config["image"], "config.image")


def _check_question_group_item(config):
    _check_object(config, "config", required={"grid": dict}, optional={"image": dict})
    grid = config["grid"]
    _check_object(
        grid, "config.grid", required={"columns": dict},
        optional={"shuffle_questions": bool},
    )
    _check_choice(
        grid["columns"], "config.grid.columns",
        types=_GRID_CHOICE_TYPES, allow_other=False,
    )
    if "image" in config:
        _check_image(config["image"], "config.image")


def _check_image_item(config):
    _check_object(config, "config", required={"image": dict})
    _check_image(config["image"], "config.image")


def _check_video_item(config):
    _check_object(config, "config", required={"video": dict}, optional={"caption": str})
    video = config["video"]
    _check_object(
        video, "config.video", required={"youtube_uri": str},
        optional={"properties": dict},
    )
    _check_text(video["youtube_uri"], "config.video.youtube_uri")
    if "properties" in video:
        _check_media_properties(video["properties"], "config.video.properties")


def _check_choice_question(config):
    _check_choice(config, "config")


def _check_text_question(config):
    _check_object(config, "config", optional={"paragraph": bool})


def _check_scale_question(config):
    _check_object(
        config, "config", required={"low": int, "high": int},
        optional={"low_label": str, "high_label": str},
    )
    if config["low"] >= config["high"]:
        raise _invalid("config.low must be less than config.high.")


def _check_date_question(config):
    _check_object(config, "config", optional={"include_time": bool, "include_year": bool})


def _check_time_question(config):
    _check_object(config, "config", optional={"duration": bool})


def _check_file_upload_question(config):
    _check_object(
        config, "config",
        optional={"types": list, "max_files": int, "max_file_size": int},
    )
    for file_type in config.get("types", []):
        _check_one_of(file_type, _FILE_TYPES, "config.types[]")
    for key in ("max_files", "max_file_size"):
        if config.get(key, 1) < 1:
            raise _invalid(f"config.{key} must be at least 1.")


def _check_rating_question(config):
    _check_object(
        config, "config", required={"rating_scale_level": int, "icon_type": str},
    )
    if config["rating_scale_level"] < 1:
        raise _invalid("config.rating_scale_level must be at least 1.")
    _check_one_of(config["icon_type"], _RATING_ICON_TYPES, "config.icon_type")


def _check_row_question(config):
    _check_object(config, "config", required={"title": str})
    _check_text(config["title"], "config.title")
_ITEM_CONFIG_CHECKERS = {
    Item.Kind.QUESTION: _check_question_item,
    Item.Kind.QUESTION_GROUP: _check_question_group_item,
    Item.Kind.PAGE_BREAK: _check_empty,
    Item.Kind.TEXT: _check_empty,
    Item.Kind.IMAGE: _check_image_item,
    Item.Kind.VIDEO: _check_video_item,
}
_QUESTION_CONFIG_CHECKERS = {
    Question.Kind.CHOICE: _check_choice_question,
    Question.Kind.TEXT: _check_text_question,
    Question.Kind.SCALE: _check_scale_question,
    Question.Kind.DATE: _check_date_question,
    Question.Kind.TIME: _check_time_question,
    Question.Kind.FILE_UPLOAD: _check_file_upload_question,
    Question.Kind.RATING: _check_rating_question,
    Question.Kind.ROW: _check_row_question,
}


def _validate_config(checkers, kind, config):
    checker = checkers.get(kind)
    if checker is None:
        raise ValidationError({"kind": f"Unknown kind '{kind}'."})
    checker(config)


def _check_placement(item_kind, question_kinds):
    if item_kind == Item.Kind.QUESTION:
        if len(question_kinds) > 1 or Question.Kind.ROW in question_kinds:
            raise ValidationError("A question item holds exactly one non-row question.")
    elif item_kind == Item.Kind.QUESTION_GROUP:
        if any(kind != Question.Kind.ROW for kind in question_kinds):
            raise ValidationError("A question group holds only row questions.")
    elif question_kinds:
        raise ValidationError(f"A {item_kind} item cannot hold questions.")
