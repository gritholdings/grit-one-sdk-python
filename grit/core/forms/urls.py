from django.urls import path
from grit.core.forms import views
urlpatterns = [
    path('<uuid:form_id>/', views.form_detail, name='forms_api_form'),
    path('<uuid:form_id>/items/', views.form_items, name='forms_api_items'),
    path('<uuid:form_id>/items/<uuid:item_id>/', views.form_item, name='forms_api_item'),
]
