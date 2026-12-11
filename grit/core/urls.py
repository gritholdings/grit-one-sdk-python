from django.contrib import admin
from django.urls import path, include
from django.views.generic import RedirectView
from home import views as home_views
from grit.core import views as core_views
from grit.core.metadata import metadata
from grit.core.metadata.autodiscover import autodiscover
from grit.core.shortcuts import auth_redirect
from grit.core.workflows import views as workflow_views
autodiscover()
urlpatterns = [
    path('health/', core_views.health, name='health'),
    path('api/workflows/', include('grit.core.workflows.urls')),
    path('api/forms/', include('grit.core.forms.urls')),
    path('workflows/', workflow_views.workflow_list_page, name='workflow_list_page'),
    path('workflows/<str:workflow_id>/', workflow_views.workflow_detail_page, name='workflow_detail_page'),
    path('auth/', include('grit.auth.urls')),
    path('admin/', admin.site.urls),
    path('profile/', home_views.profile, name='profile'),
    path('app/<str:app_name>/', core_views.app_specific_view, name='app_specific'),
    path('app/', core_views.app_view, name='app'),
    path('', include('app.urls')),
]
if hasattr(home_views, 'IndexView'):
    urlpatterns += [
        path('', home_views.IndexView.as_view(), name='index'),
    ]
else:
    urlpatterns += [
        path('', auth_redirect('app', 'home'), name='index'),
    ]
if hasattr(home_views, 'OnboardingView'):
    urlpatterns += [
        path('onboarding/', RedirectView.as_view(pattern_name='onboarding', permanent=False),
             {'step': 1}, name='onboarding_default'),
        path('onboarding/<int:step>/', home_views.OnboardingView.as_view(), name='onboarding'),
    ]
else:
    urlpatterns += [
        path('onboarding/', RedirectView.as_view(url='/', permanent=False), name='onboarding_default'),
        path('onboarding/<int:step>/', RedirectView.as_view(url='/', permanent=False), name='onboarding'),
    ]
metadata_patterns = metadata.get_urlpatterns()
if metadata_patterns:
    urlpatterns += metadata_patterns