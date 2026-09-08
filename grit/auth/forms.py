import re
from django import forms
from django.contrib.auth import authenticate
from django.contrib.auth.forms import (
    UserCreationForm, UserChangeForm,
    PasswordChangeForm, PasswordResetForm, SetPasswordForm
)
from .models import CustomUser


class SignUpForm(UserCreationForm):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.label_suffix = ''
        for field in self.fields.values():
            field.label_attrs = {'class': 'block text-sm font-medium text-gray-700 mb-1'}
    email = forms.EmailField(
        max_length=254,
        required=True,
        widget=forms.EmailInput(attrs={'class': 'form-control w-full mt-1 px-3 py-2 border rounded-lg'})
    )
    password1 = forms.CharField(
        widget=forms.PasswordInput(attrs={'class': 'form-control w-full mt-1 px-3 py-2 border rounded-lg'}),
        label="Password"
    )
    password2 = forms.CharField(
        widget=forms.PasswordInput(attrs={'class': 'form-control w-full mt-1 px-3 py-2 border rounded-lg'}),
        label="Confirm Password"
    )

    class Meta:
        model = CustomUser
        fields = ('email', 'password1', 'password2')


class CustomUserCreationForm(UserCreationForm):
    class Meta:
        model = CustomUser
        fields = ('email',)


class CustomUserChangeForm(UserChangeForm):
    class Meta:
        model = CustomUser
        fields = ('email',)


class EmailAuthenticationForm(forms.Form):
    email = forms.EmailField(label='Email')
    password = forms.CharField(label='Password', strip=False, widget=forms.PasswordInput)

    def __init__(self, request=None, *args, **kwargs):
        super(EmailAuthenticationForm, self).__init__(*args, **kwargs)
        self.request = request
        self.user_cache = None

    def clean(self):
        email = self.cleaned_data.get('email')
        password = self.cleaned_data.get('password')
        if email and password:
            self.user_cache = authenticate(self.request, email=email, password=password)
            if self.user_cache is None:
                raise forms.ValidationError("Invalid email or password.")
            else:
                self.confirm_login_allowed(self.user_cache)
        return self.cleaned_data

    def confirm_login_allowed(self, user):
        if not user.is_active:
            raise forms.ValidationError("This account is inactive.")

    def get_user(self):
        return self.user_cache


class CustomPasswordChangeForm(PasswordChangeForm):
    old_password = forms.CharField(
        widget=forms.PasswordInput(attrs={'class': 'form-control', 'placeholder': 'Current Password'}),
        label='Current Password'
    )
    new_password1 = forms.CharField(
        widget=forms.PasswordInput(attrs={'class': 'form-control', 'placeholder': 'New Password'}),
        label='New Password'
    )
    new_password2 = forms.CharField(
        widget=forms.PasswordInput(attrs={'class': 'form-control', 'placeholder': 'Confirm New Password'}),
        label='Confirm New Password'
    )


class CustomPasswordResetForm(PasswordResetForm):
    email = forms.EmailField(
        widget=forms.EmailInput(
            attrs={
                'class': 'w-full mt-1 px-3 py-2 border rounded-lg',
                'placeholder': 'Enter your email address'
            }
        ),
        label='Email Address'
    )


class MFAVerifyForm(forms.Form):
    _OTP_RE = re.compile(r'^\d{6}$')
    _BACKUP_RE = re.compile(r'^[0-9a-f]{8}$')
    code = forms.CharField(
        max_length=20,
        widget=forms.TextInput(attrs={
            'class': 'form-control w-full mt-1 px-3 py-2 border rounded-lg',
            'placeholder': 'Enter 6-digit code',
            'autofocus': True,
            'autocomplete': 'one-time-code',
            'inputmode': 'numeric',
        })
    )

    def clean_code(self):
        code = self.cleaned_data.get('code', '')
        code = re.sub(r'\s+', '', code).lower()
        if not (self._OTP_RE.match(code) or self._BACKUP_RE.match(code)):
            raise forms.ValidationError(
                'Enter a valid code: a 6-digit verification code or an '
                '8-character backup code.'
            )
        return code


class MFADisableForm(forms.Form):
    password = forms.CharField(
        widget=forms.PasswordInput(attrs={
            'class': 'form-control w-full mt-1 px-3 py-2 border rounded-lg',
            'placeholder': 'Enter your password',
        })
    )


class CustomSetPasswordForm(SetPasswordForm):
    new_password1 = forms.CharField(
        widget=forms.PasswordInput(attrs={
            'class': 'w-full mt-1 px-3 py-2 border rounded-lg',
            'required': True
        }),
        label='New Password',
        help_text=None
    )
    new_password2 = forms.CharField(
        widget=forms.PasswordInput(attrs={
            'class': 'w-full mt-1 px-3 py-2 border rounded-lg',
            'required': True
        }),
        label='Confirm New Password',
        help_text=None
    )