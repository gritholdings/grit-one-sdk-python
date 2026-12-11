import json
from typing import Literal
from django.contrib.auth.decorators import login_required
from django.core.exceptions import NON_FIELD_ERRORS, ObjectDoesNotExist
from django.http import Http404, JsonResponse
from django.shortcuts import get_object_or_404
from django.views.decorators.http import require_http_methods
from app import settings
from grit.core.db.models.form import Form
from grit.core.forms.services import (
    InvalidItemError,
    create_item,
    delete_item,
    load_response_page,
    move_item,
    serialize_form,
    update_item,
)
from grit.core.metadata import metadata
from grit.core.metadata.views import get_model_key
from grit.core.utils.permissions import check_group_permission, check_profile_permission


@login_required
@require_http_methods(["GET"])
def form_detail(request, form_id):
    form = _get_form(request.user, form_id)
    return _form_response(request.user, form)


@login_required
@require_http_methods(["POST"])
def form_items(request, form_id):
    form = _get_form(request.user, form_id, edit=True)
    return _save(request, form, lambda data: create_item(form, data), status=201)


@login_required
@require_http_methods(["PATCH", "DELETE"])
def form_item(request, form_id, item_id):
    form = _get_form(request.user, form_id, edit=True)
    if request.method == "DELETE":
        try:
            delete_item(form, item_id)
        except ObjectDoesNotExist:
            raise Http404()
        return _form_response(request.user, form)
    return _save(request, form, lambda data: update_item(form, item_id, data))


@login_required
@require_http_methods(["POST"])
def form_item_move(request, form_id, item_id):
    form = _get_form(request.user, form_id, edit=True)

    def move(data):
        if not isinstance(data, dict) or set(data) != {"index"}:
            raise InvalidItemError({NON_FIELD_ERRORS: ['Send the move as {"index": N}.']})
        move_item(form, item_id, data["index"])
    return _save(request, form, move)


@login_required
@require_http_methods(["GET"])
def form_responses(request, form_id):
    form = _get_form(request.user, form_id)
    return JsonResponse(load_response_page(form, request.GET.get("page")))


def _save(request, form, change, status=200):
    try:
        data = json.loads(request.body)
    except ValueError:
        return JsonResponse({"errors": {NON_FIELD_ERRORS: ["Send the item as JSON."]}}, status=400)
    try:
        change(data)
    except InvalidItemError as error:
        return JsonResponse({"errors": error.errors}, status=400)
    except ObjectDoesNotExist:
        raise Http404()
    return _form_response(request.user, form, status=status)


def _get_form(user, form_id, edit=False):
    if not _allowed(user, "view", "allow_read"):
        raise Http404()
    if edit and not _allowed(user, "change", "allow_edit"):
        raise Http404()
    return get_object_or_404(Form.scoped.for_user(user), pk=form_id)


def _allowed(user, action, profile_permission: Literal["allow_read", "allow_edit"]):
    if user.is_superuser:
        return True
    model_key = get_model_key(Form, metadata.get(Form))
    return (
        user.has_perm(f"{Form._meta.app_label}.{action}_{model_key}")
        or check_group_permission(user, model_key, settings.APP_METADATA_SETTINGS)
        or check_profile_permission(user, model_key, profile_permission, settings.APP_METADATA_SETTINGS)
    )


def _form_response(user, form, status=200):
    return JsonResponse(
        {"form": serialize_form(form), "can_edit": _allowed(user, "change", "allow_edit")},
        status=status,
    )
