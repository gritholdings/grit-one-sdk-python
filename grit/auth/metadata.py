from django import forms
from grit.core.metadata import metadata
from grit.auth.models import CustomUser


class UserForm(forms.ModelForm):
    class Meta:
        model = CustomUser
        fields = ['first_name', 'last_name', 'is_active', 'profile']


@metadata.register(CustomUser)
class UserMetadata(metadata.ModelMetadata):
    model_key = 'user'
    exclude = ('password',)
    can_create = False
    can_delete = False
    ordering = ('email',)
    list_display = ('email', 'first_name', 'last_name', 'profile', 'is_active', 'last_login')
    fieldsets = (
        ('Basic Information', {
            'fields': ('email', 'first_name', 'last_name', 'is_active', 'profile')
        }),
        ('Access', {
            'fields': ('is_staff', 'is_superuser', 'is_email_verified', 'last_login')
        }),
    )
    form = UserForm
