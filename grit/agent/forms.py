import json
from django import forms
from grit.core.admin.metadata import MetadataMixin
from grit.agent.models import Agent
from grit.agent.settings import agent_settings
from grit.agent.constants import (
    OPENAI_MODEL_CONFIG,
    CLAUDE_MODEL_CONFIG,
    BEDROCK_MODEL_CONFIG,
    REASONING_EFFORT_CHOICES,
    get_grouped_model_choices,
    parse_model,
    build_model,
)
ALL_MODEL_CONFIG = {**OPENAI_MODEL_CONFIG, **CLAUDE_MODEL_CONFIG, **BEDROCK_MODEL_CONFIG}


def _grouped_model_choices(include_value=None):
    return get_grouped_model_choices(
        enabled_providers=agent_settings.AVAILABLE_MODEL_PROVIDERS,
        include_value=include_value,
    )


class AgentForm(MetadataMixin, forms.ModelForm):
    name = forms.CharField()
    model = forms.ChoiceField(
        required=False,
        choices=_grouped_model_choices(),
        help_text="Select the AI model for this agent. The value is a "
                  "provider/model identifier (e.g. openai/gpt-4o, "
                  "bedrock/us.anthropic.claude-opus-4-7); Bedrock options route "
                  "through AWS Bedrock automatically."
    )
    reasoning_effort = forms.ChoiceField(
        required=False,
        choices=REASONING_EFFORT_CHOICES,
        help_text="Control reasoning depth for OpenAI reasoning models (gpt-5, o1, o3, ...)"
    )
    tags = forms.CharField(
        required=False,
        help_text='Tags as JSON (e.g. {"Type": "sales"})'
    )
    metadata_fields = ('model', 'reasoning_effort')

    class Meta:
        model = Agent
        fields = ['name']

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if self.instance and self.instance.pk:
            if isinstance(self.instance.metadata, dict):
                model_value = self.instance.metadata.get('model') or build_model(
                    self.instance.metadata.get('model_name', ''),
                    self.instance.metadata.get('model_provider'),
                )
                self.fields['model'].choices = _grouped_model_choices(
                    include_value=model_value
                )
                if model_value:
                    self.fields['model'].initial = model_value
                reasoning_effort_value = self.instance.metadata.get('reasoning_effort', '')
                if reasoning_effort_value and any(choice[0] == reasoning_effort_value for choice in self.fields['reasoning_effort'].choices):
                    self.fields['reasoning_effort'].initial = reasoning_effort_value
                tags_dict = self.instance.metadata.get('tags', {})
                if isinstance(tags_dict, dict) and tags_dict:
                    self.fields['tags'].initial = json.dumps(tags_dict)

    def clean(self):
        cleaned_data = super().clean() or {}
        provider, model_id = parse_model(cleaned_data.get('model') or '')
        if provider == 'bedrock' and model_id not in BEDROCK_MODEL_CONFIG:
            raise forms.ValidationError(
                f"'{model_id}' is not a valid Bedrock model ID. Bedrock models "
                f"must be one of the configured IDs: {', '.join(BEDROCK_MODEL_CONFIG)}."
            )
        return cleaned_data

    def save(self, commit=True):
        instance = super().save(commit=False)
        if instance.metadata is None:
            instance.metadata = {}
        instance.metadata.pop('model_name', None)
        instance.metadata.pop('model_provider', None)
        tags_value = self.cleaned_data.get('tags', '')
        if tags_value:
            try:
                instance.metadata['tags'] = json.loads(tags_value)
            except json.JSONDecodeError:
                instance.metadata['tags'] = {'Type': tags_value}
        if commit:
            instance.save()
        return instance

    def clean_name(self):
        name = self.cleaned_data.get('name')
        if not name or not name.strip():
            raise forms.ValidationError("Agent name cannot be empty")
        return name.strip()
