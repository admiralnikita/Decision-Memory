from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    EventViewSet,
    TeamViewSet,
    DNACaptureView, 
    DNASearchView, 
    DNAReplicateView,
    EventDNAUsageListView,
    DNAUsageUpdateView,
    DNADecisionView,
    DNADecisionSimulateView,
    DecisionPlaybookPreviewView,
    DecisionPlaybookApplyView,
    DNADecisionReportView,
    DNADecisionHistoryView,
    DNADecisionHistoryDetailView,
    DecisionPatternsView,
    TeamDecisionQualityView,
    TeamDecisionQualityHistoryView,
    TeamReviewInboxView,
    TeamDecisionQualityReportView,
    TeamDecisionDebtView,
    TeamDecisionDebtTrendView,
    TeamDecisionSlaSummaryView,
    TeamShareLinkView,
    ShareReadOnlyView,
    TeamSettingsView,
    TeamSubscriptionCheckoutView,
    TeamSubscriptionConfirmView,
    TeamInviteView,
    TeamMembersView,
    NotificationListView,
    NotificationMarkAllReadView,
    NotificationActionView,
    SocialLoginView,
    AsyncJobCreateView,
    AsyncJobDetailView,
)

router = DefaultRouter()
router.register(r'events', EventViewSet, basename='events')
router.register(r'teams', TeamViewSet, basename='teams')

urlpatterns = [
    path('', include(router.urls)),
                                       
                                 
    path('events/<int:pk>/capture/', DNACaptureView.as_view(), name='dna-capture'),

                                          
                                                   
    path('dna/search/', DNASearchView.as_view(), name='dna-search'),

                                                     
                                   
    path('events/<int:pk>/replicate/', DNAReplicateView.as_view(), name='dna-replicate'),
    path('events/<int:pk>/usages/', EventDNAUsageListView.as_view(), name='event-dna-usages'),

                                            
                                
    path('dna_usages/<int:pk>/', DNAUsageUpdateView.as_view(), name='dna-evolution'),
    path('events/<int:pk>/decision/', DNADecisionView.as_view(), name='dna-decision'),
    path('events/<int:pk>/simulate/', DNADecisionSimulateView.as_view(), name='dna-simulate'),
    path('events/<int:pk>/playbook/preview/', DecisionPlaybookPreviewView.as_view(), name='dna-playbook-preview'),
    path('events/<int:pk>/playbook/apply/', DecisionPlaybookApplyView.as_view(), name='dna-playbook-apply'),
    path('events/<int:pk>/report/decision.pdf', DNADecisionReportView.as_view(), name='dna-report-decision'),
    path('dna/history/', DNADecisionHistoryView.as_view(), name='dna-history'),
    path('dna/history/<int:record_id>/', DNADecisionHistoryDetailView.as_view(), name='dna-history-detail'),
    path('decision-patterns/', DecisionPatternsView.as_view(), name='decision-patterns'),
    path('teams/<int:team_id>/decision-quality/', TeamDecisionQualityView.as_view(), name='team-decision-quality'),
    path('teams/<int:team_id>/decision-quality/history/', TeamDecisionQualityHistoryView.as_view(), name='team-decision-quality-history'),
    path('teams/<int:team_id>/review-inbox/', TeamReviewInboxView.as_view(), name='team-review-inbox'),
    path('teams/<int:team_id>/decision-debt/', TeamDecisionDebtView.as_view(), name='team-decision-debt'),
    path('teams/<int:team_id>/decision-debt/trend/', TeamDecisionDebtTrendView.as_view(), name='team-decision-debt-trend'),
    path('teams/<int:team_id>/decision-sla/summary/', TeamDecisionSlaSummaryView.as_view(), name='team-decision-sla-summary'),
    path('teams/<int:team_id>/reports/decision-quality.pdf', TeamDecisionQualityReportView.as_view(), name='team-decision-quality-report'),
    path('teams/<int:team_id>/settings/', TeamSettingsView.as_view(), name='team-settings'),
    path('teams/<int:team_id>/billing/checkout/', TeamSubscriptionCheckoutView.as_view(), name='team-billing-checkout'),
    path('teams/<int:team_id>/billing/confirm/', TeamSubscriptionConfirmView.as_view(), name='team-billing-confirm'),
    path('teams/<int:team_id>/invites/', TeamInviteView.as_view(), name='team-invites'),
    path('teams/<int:team_id>/members/', TeamMembersView.as_view(), name='team-members'),
    path('teams/<int:team_id>/share-links/', TeamShareLinkView.as_view(), name='team-share-links'),
    path('notifications/', NotificationListView.as_view(), name='notifications'),
    path('notifications/mark-all-read/', NotificationMarkAllReadView.as_view(), name='notifications-mark-all-read'),
    path('notifications/<int:pk>/<str:action>/', NotificationActionView.as_view(), name='notification-action'),
    path('share/ro/<str:token>/', ShareReadOnlyView.as_view(), name='share-read-only'),
    path('auth/social/login/', SocialLoginView.as_view(), name='auth-social-login'),
    path('jobs/', AsyncJobCreateView.as_view(), name='jobs-create'),
    path('jobs/<int:pk>/', AsyncJobDetailView.as_view(), name='jobs-detail'),
]
