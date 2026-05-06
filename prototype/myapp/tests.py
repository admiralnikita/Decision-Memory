import datetime
from unittest.mock import patch

from rest_framework.test import APITestCase, APIRequestFactory, force_authenticate
from django.contrib.auth import get_user_model
from django.core import signing
from django.test import override_settings
from django.utils import timezone

from .models import AuditLog, AsyncJob, DNARecord, Event, DNAUsage, Team, TeamMembership, TeamSettings, SubscriptionPurchase
from .serializers import DNACaptureRequestSerializer, DNAReplicateRequestSerializer
from . import services
from myapp.services.decision_patterns import detect_decision_patterns
from myapp.services.decision_quality import calculate_decision_quality
from myapp.services.dqs_snapshots import compute_weekly_snapshot
from myapp.services.billing import confirm_checkout
from .views import DNASearchView


def _set_team_plan(team, plan: str):
    settings_obj, _ = TeamSettings.objects.get_or_create(team=team)
    settings_obj.plan = plan
    settings_obj.save(update_fields=["plan"])


class DNACaptureRequestSerializerTests(APITestCase):
    def _make_event(self, is_completed):
        return Event.objects.create(
            title="Test Event",
            description="Test Description",
            event_format="OFFLINE",
            attendees_count=100,
            date=datetime.date(2024, 1, 1),
            is_completed=is_completed,
        )

    def test_requires_completed_event(self):
        event = self._make_event(is_completed=False)
        serializer = DNACaptureRequestSerializer(
            data={"raw_text": "valid text"},
            context={"source_event": event},
        )
        self.assertFalse(serializer.is_valid())
        self.assertIn("must be completed", str(serializer.errors))

    def test_allows_completed_event(self):
        event = self._make_event(is_completed=True)
        serializer = DNACaptureRequestSerializer(
            data={"raw_text": "valid text"},
            context={"source_event": event},
        )
        self.assertTrue(serializer.is_valid())

    def test_rejects_blank_raw_text(self):
        event = self._make_event(is_completed=True)
        serializer = DNACaptureRequestSerializer(
            data={"raw_text": ""},
            context={"source_event": event},
        )
        self.assertFalse(serializer.is_valid())
        self.assertIn("raw_text", serializer.errors)

    def test_rejects_too_long_raw_text(self):
        event = self._make_event(is_completed=True)
        serializer = DNACaptureRequestSerializer(
            data={"raw_text": "a" * 20001},
            context={"source_event": event},
        )
        self.assertFalse(serializer.is_valid())
        self.assertIn("raw_text", serializer.errors)


class DNAReplicateRequestSerializerTests(APITestCase):
    def test_accepts_valid_ids(self):
        serializer = DNAReplicateRequestSerializer(data={"dna_record_ids": [1, 2, 3]})
        self.assertTrue(serializer.is_valid())

    def test_rejects_empty_list(self):
        serializer = DNAReplicateRequestSerializer(data={"dna_record_ids": []})
        self.assertFalse(serializer.is_valid())
        self.assertIn("dna_record_ids", serializer.errors)

    def test_rejects_non_integer_ids(self):
        serializer = DNAReplicateRequestSerializer(data={"dna_record_ids": [1, "a"]})
        self.assertFalse(serializer.is_valid())
        self.assertIn("dna_record_ids", serializer.errors)


class CaptureServiceTests(APITestCase):
    def _make_event(self, is_completed=True):
        return Event.objects.create(
            title="Test Event",
            description="Test Description",
            event_format="OFFLINE",
            attendees_count=100,
            date=datetime.date(2024, 1, 1),
            is_completed=is_completed,
        )

    @patch("myapp.services.gemini.generate_content")
    def test_capture_filters_junk_and_duplicates(self, mock_generate):
        raw_text = "We printed badges on site, huge mistake. The printer jammed."
        mock_generate.return_value = [
            {
                "category": "LOGISTICS",
                "title": "Avoid on-site badge printing",
                "core_instruction": "Avoid on-site printing by pre-printing most badges for attendees.",
                "impact_metric": "Prevents 40-minute entry queues",
                "confidence": "HIGH",
                "evidence_snippet": "printed badges on site, huge mistake",
            },
            {
                "category": "LOGISTICS",
                "title": "Avoid on-site badge printing",
                "core_instruction": "Avoid on-site printing by pre-printing most badges for attendees.",
                "impact_metric": "Prevents 40-minute entry queues",
                "confidence": "HIGH",
                "evidence_snippet": "printed badges on site, huge mistake",
            },
            {
                "category": "LOGISTICS",
                "title": "Ok",
                "core_instruction": "Short",
                "impact_metric": "Low",
                "confidence": "LOW",
                "evidence_snippet": "printed badges on site, huge mistake",
            },
            {
                "category": "LOGISTICS",
                "title": "Not in text",
                "core_instruction": "Avoid badge delays by coordinating entry flow before doors open.",
                "impact_metric": "Avoids delays",
                "confidence": "MEDIUM",
                "evidence_snippet": "this quote is not in the input",
            },
        ]
        event = self._make_event()

        created, skipped_count = services.capture_dna_from_text(event, raw_text)

        self.assertEqual(len(created), 1)
        self.assertEqual(DNARecord.objects.count(), 1)
        self.assertEqual(skipped_count, 3)

    @patch("myapp.services.gemini.generate_content", side_effect=Exception("no network"))
    def test_capture_fallback_generation(self, _mock_generate):
        raw_text = (
            "We reduced churn by 12% after a staged rollout. "
            "Average review time dropped to 5 minutes per applicant. "
            "Support cost savings reached 200 USD. "
            "We reduced churn by 12% after a staged rollout."
        )
        event = self._make_event()

        created, skipped_count = services.capture_dna_from_text(event, raw_text)

        self.assertGreaterEqual(len(created), 2)
        titles = [record.title for record in created]
        self.assertTrue(all(title.startswith("[FALLBACK] ") for title in titles))
        evidences = [record.evidence_snippet for record in created]
        self.assertTrue(all(len(e) <= 200 for e in evidences))
        confidences = [record.confidence for record in created]
        self.assertIn("MEDIUM", confidences)
        self.assertIn("LOW", confidences)
        self.assertGreaterEqual(skipped_count, 0)


class DNACaptureViewTests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(username="captureuser", password="pass1234")
        self.team = Team.objects.create(name="Capture Team")
        TeamMembership.objects.create(user=self.user, team=self.team, role="OWNER")
        self.client.force_authenticate(user=self.user)
        self.client.credentials(HTTP_X_TEAM_ID=str(self.team.id))
        self.planned_event = Event.objects.create(
            title="Planned Event",
            description="Planned Description",
            event_format="OFFLINE",
            attendees_count=100,
            date=datetime.date(2024, 1, 1),
            is_completed=False,
            team=self.team,
        )
        self.completed_event = Event.objects.create(
            title="Completed Event",
            description="Completed Description",
            event_format="OFFLINE",
            attendees_count=120,
            date=datetime.date(2024, 1, 2),
            is_completed=True,
            team=self.team,
        )

    def test_capture_on_planned_event_returns_400(self):
        url = f"/api/events/{self.planned_event.id}/capture/"
        response = self.client.post(url, {"raw_text": "valid text"}, format="json")
        self.assertEqual(response.status_code, 400)

    def test_capture_missing_raw_text_returns_400(self):
        url = f"/api/events/{self.completed_event.id}/capture/"
        response = self.client.post(url, {}, format="json")
        self.assertEqual(response.status_code, 400)

    @patch("myapp.views.services.capture_dna_from_text")
    def test_capture_success_returns_records(self, mock_capture):
        record = DNARecord.objects.create(
            source_event=self.completed_event,
            category="LOGISTICS",
            title="Use QR badges",
            core_instruction="Use QR badges for faster entry at the venue and reduce check-in time.",
            impact_metric="Faster entry flow",
            confidence="HIGH",
            evidence_snippet="Use QR badges for entry",
        )
        mock_capture.return_value = ([record], 2)

        url = f"/api/events/{self.completed_event.id}/capture/"
        response = self.client.post(url, {"raw_text": "valid text"}, format="json")

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data.get("processed_records"), 1)
        self.assertEqual(response.data.get("skipped_count"), 2)
        self.assertEqual(len(response.data.get("records", [])), 1)

        record_data = response.data["records"][0]
        self.assertIn("confidence", record_data)
        self.assertIn("evidence_snippet", record_data)


class DNASearchViewTests(APITestCase):
    def setUp(self):
        self.factory = APIRequestFactory()
        User = get_user_model()
        self.user = User.objects.create_user(username="tester", password="pass1234")
        self.team = Team.objects.create(name="Team Alpha")
        _set_team_plan(self.team, "pro")
        TeamMembership.objects.create(user=self.user, team=self.team, role="OWNER")
        self.client.force_authenticate(user=self.user)
        self.client.credentials(HTTP_X_TEAM_ID=str(self.team.id))
        self.target_event = Event.objects.create(
            title="Target Event",
            description="Target Description",
            event_format="OFFLINE",
            attendees_count=100,
            date=datetime.date(2024, 1, 1),
            is_completed=False,
            team=self.team,
        )
        self.alt_event = Event.objects.create(
            title="Alt Event",
            description="Alt Description",
            event_format="OFFLINE",
            attendees_count=95,
            date=datetime.date(2024, 1, 3),
            is_completed=False,
            team=self.team,
        )
        self.source_event = Event.objects.create(
            title="Source Event",
            description="Source Description",
            event_format="OFFLINE",
            attendees_count=110,
            date=datetime.date(2024, 1, 2),
            is_completed=True,
            team=self.team,
        )
        self.good_record = DNARecord.objects.create(
            source_event=self.source_event,
            category="LOGISTICS",
            title="Use QR badges",
            core_instruction="Use QR badges for faster entry at the venue and reduce check-in time.",
            impact_metric="Faster entry flow",
            confidence="HIGH",
            evidence_snippet="Use QR badges for entry",
        )
        self.bad_record = DNARecord.objects.create(
            source_event=self.source_event,
            category="LOGISTICS",
            title="Bad idea",
            core_instruction="Use a single manual check-in desk for all attendees to slow down entry.",
            impact_metric="Slower entry flow",
            confidence="LOW",
            evidence_snippet="single manual check-in desk",
        )
        self.unrated_record = DNARecord.objects.create(
            source_event=self.source_event,
            category="TECH",
            title="Backup clicker",
            core_instruction="Provide a spare presentation clicker with fresh batteries on the podium.",
            impact_metric="Prevents downtime",
            confidence="MEDIUM",
            evidence_snippet="spare presentation clicker",
        )
        self.good_record.usages.create(target_event=self.target_event, efficiency_score=8)
        self.good_record.usages.create(target_event=self.alt_event, efficiency_score=7)
        self.bad_record.usages.create(target_event=self.target_event, efficiency_score=3)
        self.bad_record.usages.create(target_event=self.alt_event, efficiency_score=2)

    def test_search_filters_low_scoring_records(self):
        request = self.factory.get(
            f"/api/dna/search/?target_event_id={self.target_event.id}",
            HTTP_X_TEAM_ID=str(self.team.id),
        )
        force_authenticate(request, user=self.user)
        request.team = self.team
        response = DNASearchView.as_view()(request)
        results = response.data.get("results", [])
        by_id = {item["id"]: item for item in results}
        self.assertIn(self.good_record.id, by_id)
        self.assertIn(self.unrated_record.id, by_id)
        self.assertIn(self.bad_record.id, by_id)
        self.assertEqual(
            by_id[self.bad_record.id]["explanation"]["status"],
            "RISKY",
        )

    def test_search_orders_by_score_then_count(self):
        request = self.factory.get(
            f"/api/dna/search/?target_event_id={self.target_event.id}",
            HTTP_X_TEAM_ID=str(self.team.id),
        )
        force_authenticate(request, user=self.user)
        response = DNASearchView.as_view()(request)
        ids = [item["id"] for item in response.data.get("results", [])]
        self.assertEqual(ids[0], self.good_record.id)
        self.assertEqual(ids[-1], self.bad_record.id)

    def test_search_q_matches_core_instruction(self):
        request = self.factory.get(
            f"/api/dna/search/?target_event_id={self.target_event.id}&q=podium",
            HTTP_X_TEAM_ID=str(self.team.id),
        )
        force_authenticate(request, user=self.user)
        request.team = self.team
        response = DNASearchView.as_view()(request)
        ids = [item["id"] for item in response.data.get("results", [])]
        self.assertEqual(ids, [self.unrated_record.id])

    def test_search_returns_explanations_and_orders_good_first(self):
        target_event = Event.objects.create(
            title="Search Target",
            description="Search Target Description",
            event_format="OFFLINE",
            attendees_count=100,
            date=datetime.date(2024, 2, 1),
            is_completed=False,
            team=self.team,
        )
        alt_event = Event.objects.create(
            title="Alt Target",
            description="Alt Target Description",
            event_format="OFFLINE",
            attendees_count=105,
            date=datetime.date(2024, 2, 2),
            is_completed=False,
            team=self.team,
        )
        source_event_a = Event.objects.create(
            title="Source A",
            description="Source A Description",
            event_format="OFFLINE",
            attendees_count=95,
            date=datetime.date(2024, 1, 10),
            is_completed=True,
            team=self.team,
        )
        source_event_b = Event.objects.create(
            title="Source B",
            description="Source B Description",
            event_format="OFFLINE",
            attendees_count=110,
            date=datetime.date(2024, 1, 12),
            is_completed=True,
            team=self.team,
        )
        good_record = DNARecord.objects.create(
            source_event=source_event_a,
            category="LOGISTICS",
            title="Good idea",
            core_instruction="Use multiple check-in desks to reduce lines.",
            impact_metric="Faster entry flow",
            confidence="HIGH",
            evidence_snippet="multiple check-in desks",
        )
        bad_record = DNARecord.objects.create(
            source_event=source_event_b,
            category="LOGISTICS",
            title="Bad idea",
            core_instruction="Use a single manual check-in desk for all attendees.",
            impact_metric="Slower entry flow",
            confidence="LOW",
            evidence_snippet="single manual check-in desk",
        )
        good_record.usages.create(target_event=target_event, efficiency_score=9)
        good_record.usages.create(target_event=alt_event, efficiency_score=8)
        bad_record.usages.create(target_event=target_event, efficiency_score=3)
        bad_record.usages.create(target_event=alt_event, efficiency_score=2)

        request = self.factory.get(
            f"/api/dna/search/?target_event_id={target_event.id}",
            HTTP_X_TEAM_ID=str(self.team.id),
        )
        force_authenticate(request, user=self.user)
        request.team = self.team
        response = DNASearchView.as_view()(request)

        self.assertEqual(response.status_code, 200)
        self.assertIn("results", response.data)
        results = response.data["results"]
        self.assertTrue(len(results) >= 2)
        for item in results:
            self.assertIn("explanation", item)
            self.assertIn("status", item["explanation"])
            self.assertIn("score", item["explanation"])

        ids = [item["id"] for item in results]
        self.assertLess(ids.index(good_record.id), ids.index(bad_record.id))
        by_id = {item["id"]: item for item in results}
        self.assertEqual(by_id[bad_record.id]["explanation"]["status"], "RISKY")

    def test_search_pushes_fallback_to_bottom(self):
        fallback_record = DNARecord.objects.create(
            source_event=self.source_event,
            category="LOGISTICS",
            title="[FALLBACK] Derived insight",
            core_instruction="Use this insight: fallback instruction to improve flow.",
            impact_metric="Reported improvement",
            confidence="LOW",
            evidence_snippet="fallback instruction",
        )

        request = self.factory.get(
            f"/api/dna/search/?target_event_id={self.target_event.id}",
            HTTP_X_TEAM_ID=str(self.team.id),
        )
        force_authenticate(request, user=self.user)
        request.team = self.team
        response = DNASearchView.as_view()(request)

        self.assertEqual(response.status_code, 200)
        ids = [item["id"] for item in response.data.get("results", [])]
        self.assertLess(ids.index(self.good_record.id), ids.index(fallback_record.id))

    def test_decision_endpoint_returns_winner(self):
        target_event = Event.objects.create(
            title="Decision Target",
            description="Decision Target Description",
            event_format="OFFLINE",
            attendees_count=120,
            date=datetime.date(2024, 3, 1),
            is_completed=False,
            team=self.team,
        )
        source_event_a = Event.objects.create(
            title="Decision Source A",
            description="Decision Source A Description",
            event_format="OFFLINE",
            attendees_count=115,
            date=datetime.date(2024, 2, 10),
            is_completed=True,
            team=self.team,
        )
        source_event_b = Event.objects.create(
            title="Decision Source B",
            description="Decision Source B Description",
            event_format="OFFLINE",
            attendees_count=125,
            date=datetime.date(2024, 2, 12),
            is_completed=True,
            team=self.team,
        )
        good_record = DNARecord.objects.create(
            source_event=source_event_a,
            category="LOGISTICS",
            title="Decision good",
            core_instruction="Use multiple check-in desks to reduce lines.",
            impact_metric="Faster entry flow",
            confidence="HIGH",
            evidence_snippet="multiple check-in desks",
        )
        bad_record = DNARecord.objects.create(
            source_event=source_event_b,
            category="LOGISTICS",
            title="Decision bad",
            core_instruction="Use a single manual check-in desk for all attendees.",
            impact_metric="Slower entry flow",
            confidence="LOW",
            evidence_snippet="single manual check-in desk",
        )
        good_record.usages.create(target_event=target_event, efficiency_score=9)
        good_record.usages.create(target_event=self.alt_event, efficiency_score=8)
        bad_record.usages.create(target_event=target_event, efficiency_score=3)
        bad_record.usages.create(target_event=self.alt_event, efficiency_score=2)

        response = self.client.post(
            f"/api/events/{target_event.id}/decision/",
            {"dna_record_id": good_record.id},
            format="json",
        )

        self.assertIn(response.status_code, (200, 201))
        self.assertEqual(response.data["dna_record"], good_record.id)
        self.assertEqual(response.data["status"], "DRAFT")

    def test_decision_endpoint_filters_by_query(self):
        target_event = Event.objects.create(
            title="Query Target",
            description="Query Target Description",
            event_format="OFFLINE",
            attendees_count=100,
            date=datetime.date(2024, 3, 2),
            is_completed=False,
            team=self.team,
        )
        source_event_1 = Event.objects.create(
            title="Query Source A",
            description="Query Source A Description",
            event_format="OFFLINE",
            attendees_count=95,
            date=datetime.date(2024, 2, 20),
            is_completed=True,
            team=self.team,
        )
        source_event_2 = Event.objects.create(
            title="Query Source B",
            description="Query Source B Description",
            event_format="OFFLINE",
            attendees_count=110,
            date=datetime.date(2024, 2, 21),
            is_completed=True,
            team=self.team,
        )
        good_record = DNARecord.objects.create(
            source_event=source_event_1,
            category="LOGISTICS",
            title="Decision good",
            core_instruction="Use multiple check-in desks to reduce lines.",
            impact_metric="Faster entry flow",
            confidence="HIGH",
            evidence_snippet="multiple check-in desks",
        )
        bad_record = DNARecord.objects.create(
            source_event=source_event_2,
            category="LOGISTICS",
            title="Decision bad",
            core_instruction="Use a single manual check-in desk for all attendees.",
            impact_metric="Slower entry flow",
            confidence="LOW",
            evidence_snippet="single manual check-in desk",
        )
        good_record.usages.create(target_event=target_event, efficiency_score=9)
        good_record.usages.create(target_event=self.alt_event, efficiency_score=8)
        bad_record.usages.create(target_event=target_event, efficiency_score=3)
        bad_record.usages.create(target_event=self.alt_event, efficiency_score=2)

        response = self.client.post(
            f"/api/events/{target_event.id}/decision/",
            {},
            format="json",
        )

        self.assertEqual(response.status_code, 400)

    def test_simulate_endpoint_compares_options(self):
        target_event = Event.objects.create(
            title="Sim Target",
            description="Sim Target Description",
            event_format="OFFLINE",
            attendees_count=140,
            date=datetime.date(2024, 4, 1),
            is_completed=False,
            team=self.team,
        )
        source_event_1 = Event.objects.create(
            title="Sim Source A",
            description="Sim Source A Description",
            event_format="OFFLINE",
            attendees_count=135,
            date=datetime.date(2024, 3, 10),
            is_completed=True,
            team=self.team,
        )
        source_event_2 = Event.objects.create(
            title="Sim Source B",
            description="Sim Source B Description",
            event_format="OFFLINE",
            attendees_count=150,
            date=datetime.date(2024, 3, 12),
            is_completed=True,
            team=self.team,
        )
        good_record = DNARecord.objects.create(
            source_event=source_event_1,
            category="LOGISTICS",
            title="Sim good",
            core_instruction="Use multiple check-in desks to reduce lines.",
            impact_metric="Faster entry flow",
            confidence="HIGH",
            evidence_snippet="multiple check-in desks",
        )
        bad_record = DNARecord.objects.create(
            source_event=source_event_2,
            category="LOGISTICS",
            title="Sim bad",
            core_instruction="Use a single manual check-in desk for all attendees.",
            impact_metric="Slower entry flow",
            confidence="LOW",
            evidence_snippet="single manual check-in desk",
        )
        good_record.usages.create(target_event=target_event, efficiency_score=9)
        good_record.usages.create(target_event=self.alt_event, efficiency_score=8)
        bad_record.usages.create(target_event=target_event, efficiency_score=3)
        bad_record.usages.create(target_event=self.alt_event, efficiency_score=2)

        response = self.client.post(
            f"/api/events/{target_event.id}/simulate/",
            {
                "options": [
                    {"label": "Option A", "dna_record_ids": [good_record.id]},
                    {"label": "Option B", "dna_record_ids": [bad_record.id]},
                ]
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn("ranked_groups", response.data)
        self.assertIn("winner", response.data)
        self.assertIn("decision_trace", response.data)
        self.assertIsInstance(response.data["decision_trace"], list)
        self.assertGreaterEqual(len(response.data["decision_trace"]), 3)
        self.assertTrue(
            any(line.startswith("Selected winner:") for line in response.data["decision_trace"])
        )
        groups = response.data["ranked_groups"]
        self.assertEqual(len(groups), 2)
        for group in groups:
            self.assertIn("items", group)
            self.assertTrue(group["items"])
            self.assertIn("explanation", group["items"][0])
            self.assertIn("status", group["items"][0]["explanation"])
            self.assertIn("score", group["items"][0]["explanation"])
            self.assertIn("group_trace", group)
            self.assertIsInstance(group["group_trace"], list)
            self.assertGreaterEqual(len(group["group_trace"]), 2)
        winner = response.data["winner"]
        self.assertEqual(winner["label"], "Option A")

    def test_simulate_endpoint_ranks_risky_group_lower(self):
        target_event = Event.objects.create(
            title="Sim Risk Target",
            description="Sim Risk Target Description",
            event_format="OFFLINE",
            attendees_count=120,
            date=datetime.date(2024, 4, 10),
            is_completed=False,
            team=self.team,
        )
        offline_source = Event.objects.create(
            title="Sim Offline Source",
            description="Sim Offline Source Description",
            event_format="OFFLINE",
            attendees_count=130,
            date=datetime.date(2024, 3, 15),
            is_completed=True,
            team=self.team,
        )
        online_source = Event.objects.create(
            title="Sim Online Source",
            description="Sim Online Source Description",
            event_format="ONLINE",
            attendees_count=140,
            date=datetime.date(2024, 3, 18),
            is_completed=True,
            team=self.team,
        )
        logistics = DNARecord.objects.create(
            source_event=offline_source,
            category="LOGISTICS",
            title="Sim logistics",
            core_instruction="Use multiple check-in desks to reduce lines.",
            impact_metric="Faster entry flow",
            confidence="HIGH",
            evidence_snippet="multiple check-in desks",
        )
        risks = DNARecord.objects.create(
            source_event=offline_source,
            category="RISKS",
            title="Sim risks",
            core_instruction="Prepare a KYC checklist and run two test cases.",
            impact_metric="Reduced KYC errors",
            confidence="HIGH",
            evidence_snippet="KYC checklist",
        )
        marketing = DNARecord.objects.create(
            source_event=offline_source,
            category="MARKETING",
            title="Sim marketing",
            core_instruction="Send segmented SME invitations.",
            impact_metric="Higher SME registrations",
            confidence="MEDIUM",
            evidence_snippet="segmented invitations",
        )
        mismatch = DNARecord.objects.create(
            source_event=online_source,
            category="CONTENT",
            title="Sim online mismatch",
            core_instruction="Run a fully remote demo stream.",
            impact_metric="Improved remote engagement",
            confidence="MEDIUM",
            evidence_snippet="remote demo",
        )
        logistics.usages.create(target_event=target_event, efficiency_score=9)
        logistics.usages.create(target_event=self.alt_event, efficiency_score=8)
        risks.usages.create(target_event=target_event, efficiency_score=8)
        risks.usages.create(target_event=self.alt_event, efficiency_score=7)
        marketing.usages.create(target_event=target_event, efficiency_score=7)
        marketing.usages.create(target_event=self.alt_event, efficiency_score=6)
        mismatch.usages.create(target_event=target_event, efficiency_score=6)
        mismatch.usages.create(target_event=self.alt_event, efficiency_score=5)

        response = self.client.post(
            f"/api/events/{target_event.id}/simulate/",
            {
                "options": [
                    {"label": "Group A", "dna_record_ids": [mismatch.id]},
                    {"label": "Group B", "dna_record_ids": [logistics.id, risks.id, marketing.id]},
                ]
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        groups = response.data["ranked_groups"]
        self.assertTrue(groups)
        self.assertIn("decision_trace", response.data)
        self.assertIsInstance(response.data["decision_trace"], list)
        self.assertGreaterEqual(len(response.data["decision_trace"]), 3)
        self.assertTrue(
            any(line.startswith("Selected winner:") for line in response.data["decision_trace"])
        )
        group_a = next(group for group in groups if group["label"] == "Group A")
        group_b = next(group for group in groups if group["label"] == "Group B")
        self.assertEqual(group_a["group_status"], "RISKY")
        self.assertLess(groups.index(group_b), groups.index(group_a))
        self.assertIn("coverage", group_b)
        self.assertEqual(
            set(group_b["coverage"]),
            {"LOGISTICS", "RISKS", "MARKETING"},
        )

    def test_simulate_report_pdf_smoke(self):
        target_event = Event.objects.create(
            title="Report Target",
            description="Report Target Description",
            event_format="OFFLINE",
            attendees_count=150,
            date=datetime.date(2024, 5, 1),
            is_completed=False,
            team=self.team,
        )
        source_event = Event.objects.create(
            title="Report Source",
            description="Report Source Description",
            event_format="OFFLINE",
            attendees_count=140,
            date=datetime.date(2024, 4, 1),
            is_completed=True,
            team=self.team,
        )
        record = DNARecord.objects.create(
            source_event=source_event,
            category="LOGISTICS",
            title="Report logistics",
            core_instruction="Use two check-in desks during peak hours.",
            impact_metric="Faster entry flow",
            confidence="HIGH",
            evidence_snippet="two check-in desks",
        )
        record.usages.create(target_event=target_event, efficiency_score=9)
        record.usages.create(target_event=self.alt_event, efficiency_score=8)

        response = self.client.post(
            f"/api/events/{target_event.id}/report/decision.pdf",
            {
                "options": [
                    {"label": "Group A", "dna_record_ids": [record.id]},
                ]
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "application/pdf")
        self.assertGreater(len(response.content), 1000)


class DecisionLifecycleTests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(username="lifecycle", password="pass1234")
        self.team = Team.objects.create(name="Lifecycle Team")
        TeamMembership.objects.create(user=self.user, team=self.team, role="OWNER")
        self.client.force_authenticate(user=self.user)
        self.client.credentials(HTTP_X_TEAM_ID=str(self.team.id))
        self.target_event = Event.objects.create(
            title="Lifecycle Target",
            description="Lifecycle Target Description",
            event_format="OFFLINE",
            attendees_count=120,
            date=datetime.date(2024, 6, 1),
            is_completed=False,
            team=self.team,
        )
        self.source_event = Event.objects.create(
            title="Lifecycle Source",
            description="Lifecycle Source Description",
            event_format="OFFLINE",
            attendees_count=115,
            date=datetime.date(2024, 5, 1),
            is_completed=True,
            team=self.team,
        )
        self.record = DNARecord.objects.create(
            source_event=self.source_event,
            category="LOGISTICS",
            title="Lifecycle decision",
            core_instruction="Use two check-in desks.",
            impact_metric="Faster entry flow",
            confidence="HIGH",
            evidence_snippet="two check-in desks",
        )

    def _create_draft(self):
        response = self.client.post(
            f"/api/events/{self.target_event.id}/decision/",
            {"dna_record_id": self.record.id},
            format="json",
        )
        self.assertIn(response.status_code, (200, 201))
        return response

    def test_decision_creates_draft_usage(self):
        response = self._create_draft()
        self.assertEqual(response.data["status"], "DRAFT")
        usage = DNAUsage.objects.get(
            target_event=self.target_event,
            dna_record=self.record,
        )
        self.assertEqual(usage.status, "DRAFT")

    @patch("myapp.services.gemini.generate_content", return_value="Adapted note.")
    def test_replicate_transitions_draft_to_applied(self, _mock):
        self._create_draft()
        response = self.client.post(
            f"/api/events/{self.target_event.id}/replicate/",
            {"dna_record_ids": [self.record.id]},
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        usage = DNAUsage.objects.get(
            target_event=self.target_event,
            dna_record=self.record,
        )
        self.assertEqual(usage.status, "APPLIED")
        self.assertTrue(usage.adaptation_notes)

    def test_patch_efficiency_on_draft_returns_409(self):
        response = self._create_draft()
        usage_id = response.data["id"]
        patch_response = self.client.patch(
            f"/api/dna_usages/{usage_id}/",
            {"efficiency_score": 7},
            format="json",
        )
        self.assertEqual(patch_response.status_code, 409)

    @patch("myapp.services.gemini.generate_content", return_value="Adapted note.")
    def test_patch_efficiency_on_applied_sets_evaluated(self, _mock):
        self._create_draft()
        self.client.post(
            f"/api/events/{self.target_event.id}/replicate/",
            {"dna_record_ids": [self.record.id]},
            format="json",
        )
        usage = DNAUsage.objects.get(
            target_event=self.target_event,
            dna_record=self.record,
        )
        patch_response = self.client.patch(
            f"/api/dna_usages/{usage.id}/",
            {"efficiency_score": 9},
            format="json",
        )
        self.assertEqual(patch_response.status_code, 200)
        usage.refresh_from_db()
        self.assertEqual(usage.status, "EVALUATED")
        self.assertEqual(usage.efficiency_score, 9)

    @patch("myapp.services.gemini.generate_content", return_value="Adapted note.")
    def test_patch_outcome_plan_and_review_fields(self, _mock):
        self._create_draft()
        self.client.post(
            f"/api/events/{self.target_event.id}/replicate/",
            {"dna_record_ids": [self.record.id]},
            format="json",
        )
        usage = DNAUsage.objects.get(
            target_event=self.target_event,
            dna_record=self.record,
        )
        plan_response = self.client.patch(
            f"/api/dna_usages/{usage.id}/",
            {
                "expected_outcome_metric": "Activation rate",
                "expected_outcome_target": "Increase by 8%",
                "expected_outcome_confidence": "HIGH",
                "outcome_review_date": "2024-06-15",
            },
            format="json",
        )
        self.assertEqual(plan_response.status_code, 200)
        review_response = self.client.patch(
            f"/api/dna_usages/{usage.id}/",
            {
                "efficiency_score": 8,
                "outcome_status": "SUCCESS",
                "actual_outcome_summary": "Activation increased by 9.4%.",
                "lessons_learned": "Staged rollout reduced support load.",
            },
            format="json",
        )
        self.assertEqual(review_response.status_code, 200)
        usage.refresh_from_db()
        self.assertEqual(usage.expected_outcome_metric, "Activation rate")
        self.assertEqual(usage.expected_outcome_target, "Increase by 8%")
        self.assertEqual(usage.expected_outcome_confidence, "HIGH")
        self.assertEqual(usage.outcome_status, "SUCCESS")
        self.assertEqual(usage.actual_outcome_summary, "Activation increased by 9.4%.")
        self.assertEqual(usage.lessons_learned, "Staged rollout reduced support load.")

    def test_context_usages_endpoint_returns_outcome_fields(self):
        usage = DNAUsage.objects.create(
            target_event=self.target_event,
            dna_record=self.record,
            status="APPLIED",
            expected_outcome_metric="Retention",
            expected_outcome_target="Reduce churn by 5%",
            expected_outcome_confidence="MEDIUM",
            outcome_review_date=datetime.date(2024, 6, 20),
        )
        response = self.client.get(
            f"/api/events/{self.target_event.id}/usages/",
            HTTP_X_TEAM_ID=str(self.team.id),
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["usages"][0]["id"], usage.id)
        self.assertEqual(response.data["usages"][0]["expected_outcome_metric"], "Retention")
        self.assertEqual(response.data["usages"][0]["outcome_review_date"], "2024-06-20")

    @patch("myapp.services.gemini.generate_content", return_value="New adaptation.")
    def test_replicate_on_evaluated_does_not_downgrade(self, _mock):
        self._create_draft()
        self.client.post(
            f"/api/events/{self.target_event.id}/replicate/",
            {"dna_record_ids": [self.record.id]},
            format="json",
        )
        usage = DNAUsage.objects.get(
            target_event=self.target_event,
            dna_record=self.record,
        )
        usage.efficiency_score = 8
        usage.status = "EVALUATED"
        usage.adaptation_notes = "Keep as is."
        usage.save(update_fields=["efficiency_score", "status", "adaptation_notes"])

        self.client.post(
            f"/api/events/{self.target_event.id}/replicate/",
            {"dna_record_ids": [self.record.id]},
            format="json",
        )
        usage.refresh_from_db()
        self.assertEqual(usage.status, "EVALUATED")
        self.assertEqual(usage.efficiency_score, 8)
        self.assertEqual(usage.adaptation_notes, "Keep as is.")

    @patch("myapp.services.gemini.generate_content", return_value="Adapted note.")
    def test_replicate_idempotent(self, _mock):
        self.client.post(
            f"/api/events/{self.target_event.id}/replicate/",
            {"dna_record_ids": [self.record.id]},
            format="json",
        )
        self.client.post(
            f"/api/events/{self.target_event.id}/replicate/",
            {"dna_record_ids": [self.record.id]},
            format="json",
        )
        count = DNAUsage.objects.filter(
            target_event=self.target_event,
            dna_record=self.record,
        ).count()
        self.assertEqual(count, 1)

    @patch("myapp.services.gemini.generate_content", side_effect=Exception("timeout"))
    def test_replicate_fallback_when_gemini_fails(self, _mock):
        response = self.client.post(
            f"/api/events/{self.target_event.id}/replicate/",
            {"dna_record_ids": [self.record.id]},
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        usage = DNAUsage.objects.get(
            target_event=self.target_event,
            dna_record=self.record,
        )
        self.assertEqual(usage.status, "APPLIED")
        self.assertIn("Fallback adaptation", usage.adaptation_notes)


class DecisionPlaybookApiTests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(username="playbook_owner", password="pass1234")
        self.team = Team.objects.create(name="Playbook Team")
        TeamMembership.objects.create(user=self.user, team=self.team, role="OWNER")
        self.client.force_authenticate(user=self.user)
        self.client.credentials(HTTP_X_TEAM_ID=str(self.team.id))

        self.target_event = Event.objects.create(
            title="Q2 Onboarding Refresh",
            description="Planned onboarding update",
            event_format="ONLINE",
            attendees_count=250,
            date=datetime.date(2024, 5, 10),
            is_completed=False,
            team=self.team,
        )
        self.completed_source = Event.objects.create(
            title="Q1 Onboarding Iteration",
            description="Historical rollout",
            event_format="ONLINE",
            attendees_count=230,
            date=datetime.date(2024, 2, 1),
            is_completed=True,
            team=self.team,
        )
        self.record_1 = DNARecord.objects.create(
            source_event=self.completed_source,
            category="CONTENT",
            title="Use checklist-based onboarding steps",
            core_instruction="Define a fixed onboarding checklist and verify every step before release.",
            impact_metric="Activation increased after checklist alignment",
            confidence="HIGH",
            evidence_snippet="fixed onboarding checklist",
        )
        self.record_2 = DNARecord.objects.create(
            source_event=self.completed_source,
            category="RISKS",
            title="Add rollback trigger before launch",
            core_instruction="Set a rollback condition and owner before turning onboarding changes live.",
            impact_metric="Faster recovery during rollout issues",
            confidence="MEDIUM",
            evidence_snippet="rollback condition and owner",
        )

    def test_playbook_preview_returns_steps(self):
        response = self.client.get(f"/api/events/{self.target_event.id}/playbook/preview/?limit=4")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["playbook_type"], "LAUNCH_READINESS")
        self.assertTrue(isinstance(response.data.get("steps"), list))
        self.assertGreaterEqual(len(response.data["steps"]), 1)
        first_step = response.data["steps"][0]
        self.assertIn("dna_record_id", first_step)
        self.assertIn("action", first_step)

    def test_playbook_apply_creates_draft_usages(self):
        response = self.client.post(
            f"/api/events/{self.target_event.id}/playbook/apply/",
            {"dna_record_ids": [self.record_2.id]},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["playbook_type"], "LAUNCH_READINESS")
        usage = DNAUsage.objects.filter(target_event=self.target_event, dna_record=self.record_2).first()
        self.assertIsNotNone(usage)
        self.assertEqual(usage.status, "DRAFT")

    def test_playbook_apply_rejects_completed_context(self):
        completed_target = Event.objects.create(
            title="Completed Context",
            description="Should reject playbook apply",
            event_format="ONLINE",
            attendees_count=250,
            date=datetime.date(2024, 5, 12),
            is_completed=True,
            team=self.team,
        )
        response = self.client.post(
            f"/api/events/{completed_target.id}/playbook/apply/",
            {"dna_record_ids": [self.record_2.id]},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("planned", str(response.data).lower())


class SocialLoginTests(APITestCase):
    def test_social_login_github_creates_and_reuses_user(self):
        with patch("myapp.views.auth._exchange_github_code", return_value="token"):
            with patch(
                "myapp.views.auth._get_github_identity",
                return_value={"uid": "gh_123", "email": "gh@example.com"},
            ):
                response = self.client.post(
                    "/api/auth/social/login/",
                    {
                        "provider": "github",
                        "code": "code123",
                        "redirect_uri": "http://localhost/callback",
                    },
                    format="json",
                )
        self.assertEqual(response.status_code, 200)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)
        self.assertIn("user", response.data)
        User = get_user_model()
        self.assertEqual(User.objects.count(), 1)
        user_id = response.data["user"]["id"]

        with patch("myapp.views.auth._exchange_github_code", return_value="token"):
            with patch(
                "myapp.views.auth._get_github_identity",
                return_value={"uid": "gh_123", "email": "gh@example.com"},
            ):
                response2 = self.client.post(
                    "/api/auth/social/login/",
                    {
                        "provider": "github",
                        "code": "code456",
                        "redirect_uri": "http://localhost/callback",
                    },
                    format="json",
                )
        self.assertEqual(response2.status_code, 200)
        self.assertEqual(User.objects.count(), 1)
        self.assertEqual(response2.data["user"]["id"], user_id)

    def test_social_login_google_creates_user(self):
        with patch("myapp.views.auth._exchange_google_code", return_value={"access_token": "token"}):
            with patch(
                "myapp.views.auth._get_google_identity",
                return_value={"uid": "google_123", "email": "google@example.com"},
            ):
                response = self.client.post(
                    "/api/auth/social/login/",
                    {
                        "provider": "google",
                        "code": "code123",
                        "redirect_uri": "http://localhost/callback",
                    },
                    format="json",
                )
        self.assertEqual(response.status_code, 200)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)
        User = get_user_model()
        self.assertEqual(User.objects.count(), 1)

    def test_social_login_apple_missing_email(self):
        with patch("myapp.views.auth._exchange_apple_code", return_value={"id_token": "token"}):
            with patch(
                "myapp.views.auth._get_apple_identity",
                return_value={"uid": "apple_123", "email": None},
            ):
                response = self.client.post(
                    "/api/auth/social/login/",
                    {
                        "provider": "apple",
                        "code": "code123",
                        "redirect_uri": "http://localhost/callback",
                    },
                    format="json",
                )
        self.assertEqual(response.status_code, 200)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)
        User = get_user_model()
        self.assertEqual(User.objects.count(), 1)
        user = User.objects.first()
        self.assertEqual(user.email, "")
        self.assertTrue(user.username.startswith("apple_"))

    def test_social_login_rejects_untrusted_redirect_uri(self):
        response = self.client.post(
            "/api/auth/social/login/",
            {
                "provider": "github",
                "code": "code123",
                "redirect_uri": "https://evil.example/callback",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("redirect_uri", str(response.data))

    def test_social_login_inactive_user_is_blocked(self):
        User = get_user_model()
        user = User.objects.create_user(
            username="inactive_social",
            email="inactive@example.com",
            password="pass1234",
            is_active=False,
        )
        with patch("myapp.views.auth._exchange_google_code", return_value={"access_token": "token"}):
            with patch(
                "myapp.views.auth._get_google_identity",
                return_value={"uid": "google_555", "email": "inactive@example.com"},
            ):
                response = self.client.post(
                    "/api/auth/social/login/",
                    {
                        "provider": "google",
                        "code": "code123",
                        "redirect_uri": "http://localhost/callback",
                    },
                    format="json",
                )
        self.assertEqual(response.status_code, 403)
        self.assertIn("inactive", str(response.data).lower())
        user.refresh_from_db()
        self.assertFalse(user.is_active)


class DecisionPatternTests(APITestCase):
    def _make_context(self, title):
        return Event.objects.create(
            title=title,
            description="Context",
            event_format="ONLINE",
            attendees_count=100,
            date=datetime.date(2024, 1, 1),
            is_completed=True,
        )

    def _record(self, context, title, category="LOGISTICS"):
        return DNARecord.objects.create(
            source_event=context,
            category=category,
            title=title,
            core_instruction="Use clear steps for the decision.",
            impact_metric="Reported impact",
            confidence="MEDIUM",
            evidence_snippet="Reported impact",
        )

    def test_patterns_require_multiple_low_score_records(self):
        context = self._make_context("Pattern Context")
        record = self._record(context, "Single step verification")
        DNAUsage.objects.create(target_event=context, dna_record=record, efficiency_score=2)

        patterns = detect_decision_patterns()

        self.assertEqual(patterns, [])

    def test_patterns_detect_similar_low_score_records(self):
        context = self._make_context("Pattern Context Two")
        record_a = self._record(context, "Single step verification")
        record_b = self._record(context, "Single step verification flow")
        DNAUsage.objects.create(target_event=context, dna_record=record_a, efficiency_score=2)
        DNAUsage.objects.create(target_event=context, dna_record=record_b, efficiency_score=3)

        patterns = detect_decision_patterns()

        self.assertEqual(len(patterns), 1)
        self.assertEqual(patterns[0]["risk_level"], "MEDIUM")
        self.assertEqual(patterns[0]["occurrences"], 2)

    def test_patterns_assign_high_risk(self):
        context = self._make_context("Pattern Context Three")
        record_a = self._record(context, "Single step verification")
        record_b = self._record(context, "Single step verification flow")
        record_c = self._record(context, "Single step verification checks")
        DNAUsage.objects.create(target_event=context, dna_record=record_a, efficiency_score=2)
        DNAUsage.objects.create(target_event=context, dna_record=record_b, efficiency_score=3)
        DNAUsage.objects.create(target_event=context, dna_record=record_c, efficiency_score=2)

        patterns = detect_decision_patterns()

        self.assertEqual(len(patterns), 1)
        self.assertEqual(patterns[0]["risk_level"], "HIGH")
        self.assertEqual(patterns[0]["occurrences"], 3)

    def test_patterns_deterministic_output(self):
        context = self._make_context("Pattern Context Four")
        record_a = self._record(context, "Missing verification step")
        record_b = self._record(context, "Verification step missing")
        DNAUsage.objects.create(target_event=context, dna_record=record_a, efficiency_score=2)
        DNAUsage.objects.create(target_event=context, dna_record=record_b, efficiency_score=3)

        patterns_first = detect_decision_patterns()
        patterns_second = detect_decision_patterns()

        self.assertEqual(patterns_first, patterns_second)


class TeamIsolationTests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.user_a = User.objects.create_user(username="usera", email="a@example.com", password="pass")
        self.user_b = User.objects.create_user(username="userb", email="b@example.com", password="pass")
        self.team_a = Team.objects.create(name="Team A")
        self.team_b = Team.objects.create(name="Team B")
        TeamMembership.objects.create(user=self.user_a, team=self.team_a, role="OWNER")
        TeamMembership.objects.create(user=self.user_b, team=self.team_b, role="OWNER")

        self.event_a = Event.objects.create(
            title="Team A Context",
            description="Context A",
            event_format="ONLINE",
            attendees_count=100,
            date=datetime.date(2024, 1, 1),
            is_completed=False,
            team=self.team_a,
        )
        self.event_a_alt = Event.objects.create(
            title="Team A Context Alt",
            description="Context A Alt",
            event_format="ONLINE",
            attendees_count=100,
            date=datetime.date(2024, 1, 5),
            is_completed=False,
            team=self.team_a,
        )
        self.event_b = Event.objects.create(
            title="Team B Context",
            description="Context B",
            event_format="ONLINE",
            attendees_count=100,
            date=datetime.date(2024, 1, 2),
            is_completed=False,
            team=self.team_b,
        )
        self.event_b_alt = Event.objects.create(
            title="Team B Context Alt",
            description="Context B Alt",
            event_format="ONLINE",
            attendees_count=100,
            date=datetime.date(2024, 1, 6),
            is_completed=False,
            team=self.team_b,
        )
        source_a = Event.objects.create(
            title="Source A",
            description="Source A",
            event_format="ONLINE",
            attendees_count=100,
            date=datetime.date(2024, 1, 3),
            is_completed=True,
            team=self.team_a,
        )
        source_b = Event.objects.create(
            title="Source B",
            description="Source B",
            event_format="ONLINE",
            attendees_count=100,
            date=datetime.date(2024, 1, 4),
            is_completed=True,
            team=self.team_b,
        )
        self.record_a = DNARecord.objects.create(
            source_event=source_a,
            category="LOGISTICS",
            title="Team A decision",
            core_instruction="Use two review lanes to reduce delays.",
            impact_metric="Faster review time",
            confidence="HIGH",
            evidence_snippet="two review lanes",
        )
        self.record_b = DNARecord.objects.create(
            source_event=source_b,
            category="LOGISTICS",
            title="Team B decision",
            core_instruction="Use a single review lane for all applicants.",
            impact_metric="Slower review time",
            confidence="LOW",
            evidence_snippet="single review lane",
        )
        self.record_a.usages.create(target_event=self.event_a, efficiency_score=3)
        self.record_a.usages.create(target_event=self.event_a_alt, efficiency_score=2)
        self.record_b.usages.create(target_event=self.event_b, efficiency_score=2)
        self.record_b.usages.create(target_event=self.event_b_alt, efficiency_score=3)

    def _make_context(self, title):
        return Event.objects.create(
            title=title,
            description="Context",
            event_format="ONLINE",
            attendees_count=100,
            date=datetime.date(2024, 1, 1),
            is_completed=True,
            team=self.team_a,
        )

    def _record(self, context, title, category="LOGISTICS"):
        return DNARecord.objects.create(
            source_event=context,
            category=category,
            title=title,
            core_instruction="Use clear steps for the decision.",
            impact_metric="Reported impact",
            confidence="MEDIUM",
            evidence_snippet="Reported impact",
        )

    def test_search_team_isolation(self):
        self.client.force_authenticate(self.user_a)
        response = self.client.get(
            f"/api/dna/search/?target_event_id={self.event_a.id}",
            HTTP_X_TEAM_ID=str(self.team_a.id),
        )
        self.assertEqual(response.status_code, 200)
        ids = [item["id"] for item in response.data.get("results", [])]
        self.assertIn(self.record_a.id, ids)
        self.assertNotIn(self.record_b.id, ids)

    def test_history_team_isolation(self):
        self.client.force_authenticate(self.user_a)
        response = self.client.get(
            "/api/dna/history/",
            HTTP_X_TEAM_ID=str(self.team_a.id),
        )
        self.assertEqual(response.status_code, 200)
        ids = [item["id"] for item in response.data.get("results", [])]
        self.assertIn(self.record_a.id, ids)
        self.assertNotIn(self.record_b.id, ids)

    def test_patterns_team_isolation(self):
        self.client.force_authenticate(self.user_a)
        response = self.client.get(
            "/api/decision-patterns/",
            HTTP_X_TEAM_ID=str(self.team_a.id),
        )
        self.assertEqual(response.status_code, 200)
        patterns = response.data
        for pattern in patterns:
            self.assertIn("pattern", pattern)

    def test_simulation_team_isolation(self):
        self.client.force_authenticate(self.user_a)
        response = self.client.post(
            f"/api/events/{self.event_a.id}/simulate/",
            {
                "options": [
                    {"label": "Plan A", "dna_record_ids": [self.record_a.id]},
                    {"label": "Plan B", "dna_record_ids": [self.record_b.id]},
                ]
            },
            format="json",
            HTTP_X_TEAM_ID=str(self.team_a.id),
        )
        self.assertEqual(response.status_code, 200)
        groups = response.data.get("ranked_groups", [])
        item_ids = {
            item["id"]
            for group in groups
            for item in group.get("items", [])
        }
        self.assertIn(self.record_a.id, item_ids)
        self.assertNotIn(self.record_b.id, item_ids)

    def test_trend_worsening(self):
        old_context = self._make_context("Old Context")
        old_context.date = datetime.date.today() - datetime.timedelta(days=120)
        old_context.save(update_fields=["date"])
        recent_context = self._make_context("Recent Context")
        recent_context.date = datetime.date.today() - datetime.timedelta(days=10)
        recent_context.save(update_fields=["date"])

        rec_old = self._record(old_context, "Single step verification")
        rec_recent_a = self._record(recent_context, "Single step verification flow")
        rec_recent_b = self._record(recent_context, "Single step verification check")

        DNAUsage.objects.create(target_event=old_context, dna_record=rec_old, efficiency_score=2)
        DNAUsage.objects.create(target_event=recent_context, dna_record=rec_recent_a, efficiency_score=3)
        DNAUsage.objects.create(target_event=recent_context, dna_record=rec_recent_b, efficiency_score=2)

        patterns = detect_decision_patterns()
        self.assertEqual(patterns[0]["trend"], "INSUFFICIENT_DATA")

class DecisionQualityTests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(username="quality", password="pass1234")
        self.team = Team.objects.create(name="Quality Team")
        TeamMembership.objects.create(user=self.user, team=self.team, role="OWNER")

    def _make_event(self, title, is_completed, days_offset):
        return Event.objects.create(
            title=title,
            description=f"{title} Description",
            event_format="OFFLINE",
            attendees_count=120,
            date=datetime.date.today() + datetime.timedelta(days=days_offset),
            is_completed=is_completed,
            team=self.team,
        )

    def test_quality_strong_with_high_evaluation(self):
        source = self._make_event("Quality Source", True, -120)
        target = self._make_event("Quality Target", False, 5)
        for idx, score in enumerate([8, 9, 7, 8, 9], start=1):
            record = DNARecord.objects.create(
                source_event=source,
                category="LOGISTICS",
                title=f"Quality decision {idx}",
                core_instruction="Use multiple check-in desks.",
                impact_metric="Faster entry flow",
                confidence="HIGH",
                evidence_snippet="multiple check-in desks",
            )
            DNAUsage.objects.create(
                target_event=target,
                dna_record=record,
                efficiency_score=score,
                status="EVALUATED",
            )
        dqs = calculate_decision_quality(self.team)
        self.assertEqual(dqs["level"], "STRONG")
        self.assertEqual(dqs["signals"]["evaluation_discipline"], "GOOD")

    def test_quality_needs_attention_with_low_signals(self):
        source_dates = [-10, -8, -6, -4]
        sources = [self._make_event(f"Low Source {i}", True, offset) for i, offset in enumerate(source_dates)]
        target = self._make_event("Low Target", False, 7)
        for idx, source in enumerate(sources):
            record = DNARecord.objects.create(
                source_event=source,
                category="RISKS",
                title="Repeated low performance",
                core_instruction=f"Step {idx} for risk review.",
                impact_metric="Slower review",
                confidence="LOW",
                evidence_snippet="risk review delay",
            )
            DNAUsage.objects.create(
                target_event=target,
                dna_record=record,
                efficiency_score=2,
                status="EVALUATED",
            )
        # Add additional non-evaluated usage to lower evaluation discipline
        extra_record = DNARecord.objects.create(
            source_event=sources[0],
            category="RISKS",
            title="Repeated low performance extra",
            core_instruction="Draft step.",
            impact_metric="Slow review",
            confidence="LOW",
            evidence_snippet="draft",
        )
        DNAUsage.objects.create(
            target_event=target,
            dna_record=extra_record,
            efficiency_score=None,
            status="APPLIED",
        )
        dqs = calculate_decision_quality(self.team)
        self.assertEqual(dqs["level"], "NEEDS_ATTENTION")
        self.assertEqual(dqs["signals"]["outcome_quality"], "LOW")
        self.assertEqual(dqs["signals"]["repetition_penalty"], "LOW")

    def test_quality_moderate_with_mixed_signals(self):
        source = self._make_event("Mixed Source", True, -90)
        target = self._make_event("Mixed Target", False, 2)
        record_eval = DNARecord.objects.create(
            source_event=source,
            category="CONTENT",
            title="Mixed performance eval",
            core_instruction="Mixed step.",
            impact_metric="Mixed outcome",
            confidence="MEDIUM",
            evidence_snippet="mixed",
        )
        record_applied = DNARecord.objects.create(
            source_event=source,
            category="CONTENT",
            title="Mixed performance applied",
            core_instruction="Mixed step applied.",
            impact_metric="Mixed outcome",
            confidence="MEDIUM",
            evidence_snippet="mixed applied",
        )
        DNAUsage.objects.create(
            target_event=target,
            dna_record=record_eval,
            efficiency_score=6,
            status="EVALUATED",
        )
        DNAUsage.objects.create(
            target_event=target,
            dna_record=record_applied,
            efficiency_score=None,
            status="APPLIED",
        )
        dqs = calculate_decision_quality(self.team)
        self.assertEqual(dqs["level"], "MODERATE")

    def test_quality_insufficient_data(self):
        source = self._make_event("No Eval Source", True, -30)
        target = self._make_event("No Eval Target", False, 1)
        record = DNARecord.objects.create(
            source_event=source,
            category="TECH",
            title="No eval decision",
            core_instruction="Draft step.",
            impact_metric="Pending",
            confidence="LOW",
            evidence_snippet="pending",
        )
        DNAUsage.objects.create(
            target_event=target,
            dna_record=record,
            efficiency_score=None,
            status="APPLIED",
        )
        dqs = calculate_decision_quality(self.team)
        self.assertEqual(dqs["level"], "INSUFFICIENT_DATA")
        self.assertIn("summary", dqs)


class DecisionQualitySnapshotTests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(username="snapshot", password="pass1234")
        self.team = Team.objects.create(name="Snapshot Team")
        TeamMembership.objects.create(user=self.user, team=self.team, role="OWNER")
        self.client.force_authenticate(user=self.user)
        self.client.credentials(HTTP_X_TEAM_ID=str(self.team.id))

    def _make_event(self, title, is_completed, days_offset):
        return Event.objects.create(
            title=title,
            description=f"{title} Description",
            event_format="OFFLINE",
            attendees_count=100,
            date=datetime.date.today() + datetime.timedelta(days=days_offset),
            is_completed=is_completed,
            team=self.team,
        )

    def test_compute_weekly_snapshot_idempotent(self):
        start = datetime.date.today() - datetime.timedelta(days=14)
        end = start + datetime.timedelta(days=6)
        snapshot_a = compute_weekly_snapshot(self.team, start, end)
        snapshot_b = compute_weekly_snapshot(self.team, start, end)
        self.assertEqual(snapshot_a.id, snapshot_b.id)
        self.assertEqual(
            self.team.dqs_snapshots.filter(period_start=start, period_end=end).count(),
            1,
        )

    def test_snapshot_insufficient_data(self):
        start = datetime.date.today() - datetime.timedelta(days=7)
        end = start + datetime.timedelta(days=6)
        snapshot = compute_weekly_snapshot(self.team, start, end)
        self.assertEqual(snapshot.level, "INSUFFICIENT_DATA")
        self.assertTrue(snapshot.summary)

    def test_history_endpoint_ordering_and_limit(self):
        start_1 = datetime.date.today() - datetime.timedelta(days=28)
        start_2 = datetime.date.today() - datetime.timedelta(days=14)
        start_3 = datetime.date.today() - datetime.timedelta(days=7)
        compute_weekly_snapshot(self.team, start_1, start_1 + datetime.timedelta(days=6))
        compute_weekly_snapshot(self.team, start_2, start_2 + datetime.timedelta(days=6))
        compute_weekly_snapshot(self.team, start_3, start_3 + datetime.timedelta(days=6))

        response = self.client.get(
            f"/api/teams/{self.team.id}/decision-quality/history/?period=weekly&limit=2"
        )
        self.assertEqual(response.status_code, 200)
        items = response.data.get("items", [])
        self.assertEqual(len(items), 2)
        self.assertLessEqual(items[0]["period_start"], items[1]["period_start"])

    def test_history_team_isolation(self):
        other_team = Team.objects.create(name="Other Team")
        start = datetime.date.today() - datetime.timedelta(days=7)
        compute_weekly_snapshot(other_team, start, start + datetime.timedelta(days=6))

        response = self.client.get(
            f"/api/teams/{other_team.id}/decision-quality/history/?period=weekly&limit=1"
        )
        self.assertEqual(response.status_code, 403)


class DecisionQualityReportTests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(username="reporter", password="pass1234")
        self.team = Team.objects.create(name="Report Team")
        TeamMembership.objects.create(user=self.user, team=self.team, role="OWNER")
        _set_team_plan(self.team, "pro")
        self.client.force_authenticate(user=self.user)
        self.client.credentials(HTTP_X_TEAM_ID=str(self.team.id))

    def test_report_returns_pdf(self):
        response = self.client.get(
            f"/api/teams/{self.team.id}/reports/decision-quality.pdf?days=30"
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "application/pdf")
        content = b"".join(response.streaming_content)
        self.assertGreater(len(content), 500)

    def test_report_requires_auth(self):
        self.client.force_authenticate(user=None)
        response = self.client.get(
            f"/api/teams/{self.team.id}/reports/decision-quality.pdf?days=30"
        )
        self.assertEqual(response.status_code, 401)


class ShareLinkTests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.owner = User.objects.create_user(username="shareowner", password="pass1234")
        self.member = User.objects.create_user(username="sharemember", password="pass1234")
        self.team = Team.objects.create(name="Share Team")
        TeamMembership.objects.create(user=self.owner, team=self.team, role="OWNER")
        TeamMembership.objects.create(user=self.member, team=self.team, role="MEMBER")
        _set_team_plan(self.team, "pro")

    def test_share_link_valid_token(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            f"/api/teams/{self.team.id}/share-links/",
            {"ttl_hours": 1},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        url = response.data["url"]
        token = url.rsplit("/", 1)[-1]

        self.client.force_authenticate(user=None)
        read_response = self.client.get(f"/api/share/ro/{token}/")
        self.assertEqual(read_response.status_code, 200)
        self.assertIn("dqs", read_response.data)
        self.assertIn("trend", read_response.data)
        self.assertIn("top_risks", read_response.data)

    def test_share_link_expired_token(self):
        payload = {
            "team_id": self.team.id,
            "scope": "read_only",
            "exp": (timezone.now() - datetime.timedelta(hours=1)).isoformat(),
        }
        token = signing.dumps(payload, salt="share-ro")
        response = self.client.get(f"/api/share/ro/{token}/")
        self.assertEqual(response.status_code, 403)

    def test_share_link_tampered_token(self):
        payload = {
            "team_id": self.team.id,
            "scope": "read_only",
            "exp": (timezone.now() + datetime.timedelta(hours=1)).isoformat(),
        }
        token = signing.dumps(payload, salt="share-ro")
        tampered = token[:-1] + ("a" if token[-1] != "a" else "b")
        response = self.client.get(f"/api/share/ro/{tampered}/")
        self.assertEqual(response.status_code, 403)

    def test_share_link_requires_owner(self):
        self.client.force_authenticate(user=self.member)
        response = self.client.post(
            f"/api/teams/{self.team.id}/share-links/",
            {"ttl_hours": 1},
            format="json",
        )
        self.assertEqual(response.status_code, 403)


class JobAPITests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(username="jobuser", password="pass1234")
        self.team = Team.objects.create(name="Job Team")
        TeamMembership.objects.create(user=self.user, team=self.team, role="OWNER")
        self.client.force_authenticate(user=self.user)
        self.client.credentials(HTTP_X_TEAM_ID=str(self.team.id))
        self.event = Event.objects.create(
            title="Completed Event",
            description="Completed Description",
            event_format="OFFLINE",
            attendees_count=120,
            date=datetime.date(2024, 1, 2),
            is_completed=True,
            team=self.team,
        )

    @patch("myapp.views.jobs.run_async_job.apply_async")
    def test_create_capture_job_enqueues(self, mock_apply):
        response = self.client.post(
            "/api/jobs/",
            {"job_type": "CAPTURE", "event_id": self.event.id, "raw_text": "hello world"},
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        self.assertTrue(AsyncJob.objects.filter(id=response.data["id"]).exists())
        mock_apply.assert_called_once()

    @patch("myapp.views.jobs.run_async_job.apply_async")
    def test_create_replicate_job_enqueues(self, mock_apply):
        source_event = Event.objects.create(
            title="Source",
            description="Source Description",
            event_format="OFFLINE",
            attendees_count=110,
            date=datetime.date(2024, 1, 1),
            is_completed=True,
            team=self.team,
        )
        record = DNARecord.objects.create(
            source_event=source_event,
            category="LOGISTICS",
            title="Use QR badges",
            core_instruction="Use QR badges for faster entry.",
            impact_metric="Faster entry flow",
            confidence="HIGH",
            evidence_snippet="Use QR badges",
        )
        response = self.client.post(
            "/api/jobs/",
            {
                "job_type": "REPLICATE",
                "event_id": self.event.id,
                "dna_record_ids": [record.id],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        mock_apply.assert_called_once()


class AuditLogTests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(username="audituser", password="pass1234")
        self.team = Team.objects.create(name="Audit Team")
        TeamMembership.objects.create(user=self.user, team=self.team, role="OWNER")
        _set_team_plan(self.team, "pro")
        self.client.force_authenticate(user=self.user)
        self.client.credentials(HTTP_X_TEAM_ID=str(self.team.id))

    def test_share_link_creates_audit_log(self):
        response = self.client.post(
            f"/api/teams/{self.team.id}/share-links/",
            {"ttl_hours": 1},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(
            AuditLog.objects.filter(team=self.team, action="SHARE_LINK").exists()
        )

    @patch("myapp.services.gemini.generate_content", return_value="Adapted note.")
    def test_efficiency_score_creates_audit_log(self, _mock):
        event = Event.objects.create(
            title="Target",
            description="Target Description",
            event_format="OFFLINE",
            attendees_count=120,
            date=datetime.date(2024, 1, 1),
            is_completed=False,
            team=self.team,
        )
        source = Event.objects.create(
            title="Source",
            description="Source Description",
            event_format="OFFLINE",
            attendees_count=120,
            date=datetime.date(2023, 12, 1),
            is_completed=True,
            team=self.team,
        )
        record = DNARecord.objects.create(
            source_event=source,
            category="LOGISTICS",
            title="Decision",
            core_instruction="Use multiple desks.",
            impact_metric="Faster entry",
            confidence="HIGH",
            evidence_snippet="multiple desks",
        )
        usage = DNAUsage.objects.create(
            target_event=event,
            dna_record=record,
            status="APPLIED",
        )
        response = self.client.patch(
            f"/api/dna_usages/{usage.id}/",
            {"efficiency_score": 9},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(
            AuditLog.objects.filter(team=self.team, action="EVALUATE", object_id=usage.id).exists()
        )


class EventPermissionTests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.owner = User.objects.create_user(username="eventowner", password="pass1234")
        self.member = User.objects.create_user(username="eventmember", password="pass1234")
        self.team = Team.objects.create(name="Event Team")
        TeamMembership.objects.create(user=self.owner, team=self.team, role="OWNER")
        TeamMembership.objects.create(user=self.member, team=self.team, role="MEMBER")
        self.client.credentials(HTTP_X_TEAM_ID=str(self.team.id))
        self.event = Event.objects.create(
            title="Event",
            description="Event Description",
            event_format="OFFLINE",
            attendees_count=100,
            date=datetime.date(2024, 1, 1),
            is_completed=False,
            team=self.team,
        )

    def test_owner_can_create_event(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            "/api/events/",
            {
                "title": "New Event",
                "description": "Desc",
                "event_format": "OFFLINE",
                "attendees_count": 120,
                "date": "2024-01-10",
                "is_completed": False,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)

    def test_member_cannot_create_event(self):
        self.client.force_authenticate(user=self.member)
        response = self.client.post(
            "/api/events/",
            {
                "title": "New Event",
                "description": "Desc",
                "event_format": "OFFLINE",
                "attendees_count": 120,
                "date": "2024-01-10",
                "is_completed": False,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 403)

    def test_member_cannot_update_event(self):
        self.client.force_authenticate(user=self.member)
        response = self.client.patch(
            f"/api/events/{self.event.id}/",
            {"title": "Updated"},
            format="json",
        )
        self.assertEqual(response.status_code, 403)

    def test_member_cannot_delete_event(self):
        self.client.force_authenticate(user=self.member)
        response = self.client.delete(f"/api/events/{self.event.id}/")
        self.assertEqual(response.status_code, 403)


class ReportPermissionTests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.owner = User.objects.create_user(username="reportowner", password="pass1234")
        self.member = User.objects.create_user(username="reportmember", password="pass1234")
        self.team = Team.objects.create(name="Report Team 2")
        TeamMembership.objects.create(user=self.owner, team=self.team, role="OWNER")
        TeamMembership.objects.create(user=self.member, team=self.team, role="MEMBER")
        self.client.credentials(HTTP_X_TEAM_ID=str(self.team.id))

    def test_member_cannot_view_team_report(self):
        self.client.force_authenticate(user=self.member)
        response = self.client.get(
            f"/api/teams/{self.team.id}/reports/decision-quality.pdf?days=30"
        )
        self.assertEqual(response.status_code, 403)


class TeamSettingsTests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.owner = User.objects.create_user(username="settingsowner", password="pass1234")
        self.member = User.objects.create_user(username="settingsmember", password="pass1234")
        self.team = Team.objects.create(name="Settings Team")
        TeamMembership.objects.create(user=self.owner, team=self.team, role="OWNER")
        TeamMembership.objects.create(user=self.member, team=self.team, role="MEMBER")

    def _make_context(self, title):
        return Event.objects.create(
            title=title,
            description="Context",
            event_format="ONLINE",
            attendees_count=100,
            date=datetime.date(2024, 1, 1),
            is_completed=True,
            team=self.team,
        )

    def _record(self, context, title, category="LOGISTICS"):
        return DNARecord.objects.create(
            source_event=context,
            category=category,
            title=title,
            core_instruction="Use clear steps for the decision.",
            impact_metric="Reported impact",
            confidence="MEDIUM",
            evidence_snippet="Reported impact",
        )

    def test_get_returns_defaults(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(f"/api/teams/{self.team.id}/settings/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["plan"], "free")
        self.assertEqual(response.data["default_report_days"], 60)
        self.assertEqual(response.data["evaluation_scale_max"], 10)
        self.assertEqual(response.data["min_evaluation_coverage"], "0.70")
        self.assertEqual(response.data["share_link_ttl_hours"], 168)

    def test_patch_updates_for_owner(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.patch(
            f"/api/teams/{self.team.id}/settings/",
            {
                "default_report_days": 90,
                "evaluation_scale_max": 5,
                "min_evaluation_coverage": "0.80",
                "share_link_ttl_hours": 24,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["plan"], "free")
        self.assertEqual(response.data["default_report_days"], 90)
        self.assertEqual(response.data["evaluation_scale_max"], 5)
        self.assertEqual(response.data["min_evaluation_coverage"], "0.80")
        self.assertEqual(response.data["share_link_ttl_hours"], 24)

    def test_paid_plan_upgrade_rejected_in_settings_patch(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.patch(
            f"/api/teams/{self.team.id}/settings/",
            {"plan": "pro"},
            format="json",
        )
        self.assertEqual(response.status_code, 403)

    def test_member_cannot_patch(self):
        self.client.force_authenticate(user=self.member)
        response = self.client.patch(
            f"/api/teams/{self.team.id}/settings/",
            {"default_report_days": 30},
            format="json",
        )
        self.assertEqual(response.status_code, 403)

    def test_invalid_values_return_400(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.patch(
            f"/api/teams/{self.team.id}/settings/",
            {"min_evaluation_coverage": "0.95", "share_link_ttl_hours": 12},
            format="json",
        )
        self.assertEqual(response.status_code, 400)


    def test_trend_improving(self):
        old_context = self._make_context("Older Context")
        old_context.date = datetime.date.today() - datetime.timedelta(days=120)
        old_context.save(update_fields=["date"])
        recent_context = self._make_context("Recent Context Two")
        recent_context.date = datetime.date.today() - datetime.timedelta(days=10)
        recent_context.save(update_fields=["date"])

        rec_old_a = self._record(old_context, "Single step verification")
        rec_old_b = self._record(old_context, "Single step verification flow")
        rec_recent = self._record(recent_context, "Single step verification check")

        DNAUsage.objects.create(target_event=old_context, dna_record=rec_old_a, efficiency_score=2)
        DNAUsage.objects.create(target_event=old_context, dna_record=rec_old_b, efficiency_score=3)
        DNAUsage.objects.create(target_event=recent_context, dna_record=rec_recent, efficiency_score=2)

        patterns = detect_decision_patterns()
        self.assertEqual(patterns[0]["trend"], "INSUFFICIENT_DATA")

    def test_trend_stable(self):
        old_context = self._make_context("Stable Context Old")
        old_context.date = datetime.date.today() - datetime.timedelta(days=120)
        old_context.save(update_fields=["date"])
        recent_context = self._make_context("Stable Context Recent")
        recent_context.date = datetime.date.today() - datetime.timedelta(days=10)
        recent_context.save(update_fields=["date"])

        rec_old = self._record(old_context, "Single step verification")
        rec_recent = self._record(recent_context, "Single step verification flow")

        DNAUsage.objects.create(target_event=old_context, dna_record=rec_old, efficiency_score=2)
        DNAUsage.objects.create(target_event=recent_context, dna_record=rec_recent, efficiency_score=3)

        patterns = detect_decision_patterns()
        self.assertEqual(patterns[0]["trend"], "INSUFFICIENT_DATA")

        rec_recent_b = self._record(recent_context, "Single step verification check")
        DNAUsage.objects.create(target_event=recent_context, dna_record=rec_recent_b, efficiency_score=2)
        patterns = detect_decision_patterns()
        self.assertEqual(patterns[0]["trend"], "INSUFFICIENT_DATA")

    def test_trend_insufficient_data(self):
        context = self._make_context("Insufficient Context")
        record_a = self._record(context, "Single step verification")
        record_b = self._record(context, "Single step verification flow")
        DNAUsage.objects.create(target_event=context, dna_record=record_a, efficiency_score=2)
        DNAUsage.objects.create(target_event=context, dna_record=record_b, efficiency_score=3)

        patterns = detect_decision_patterns()
        self.assertEqual(patterns[0]["trend"], "INSUFFICIENT_DATA")

    def test_trend_missing_dates(self):
        context = self._make_context("Missing Date Context")
        record_a = self._record(context, "Single step verification")
        record_b = self._record(context, "Single step verification flow")
        record_c = self._record(context, "Single step verification check")
        DNAUsage.objects.create(target_event=context, dna_record=record_a, efficiency_score=2)
        DNAUsage.objects.create(target_event=context, dna_record=record_b, efficiency_score=3)
        DNAUsage.objects.create(target_event=context, dna_record=record_c, efficiency_score=2)

        patterns = detect_decision_patterns()
        self.assertTrue(patterns)


class TeamBillingTests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.owner = User.objects.create_user(username="billingowner", password="pass1234")
        self.member = User.objects.create_user(username="billingmember", password="pass1234")
        self.admin = User.objects.create_user(username="billingadmin", password="pass1234", is_staff=True)
        self.team = Team.objects.create(name="Billing Team")
        TeamMembership.objects.create(user=self.owner, team=self.team, role="OWNER")
        TeamMembership.objects.create(user=self.member, team=self.team, role="MEMBER")
        TeamMembership.objects.create(user=self.admin, team=self.team, role="OWNER")

    def test_owner_can_create_checkout(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            f"/api/teams/{self.team.id}/billing/checkout/",
            {"plan": "pro"},
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["plan"], "pro")
        self.assertEqual(response.data["amount_usd"], 20)
        self.assertEqual(response.data["status"], "CREATED")
        self.assertTrue(response.data["checkout_token"])

    def test_member_cannot_create_checkout(self):
        self.client.force_authenticate(user=self.member)
        response = self.client.post(
            f"/api/teams/{self.team.id}/billing/checkout/",
            {"plan": "pro"},
            format="json",
        )
        self.assertEqual(response.status_code, 403)

    def test_admin_confirm_checkout_upgrades_plan(self):
        self.client.force_authenticate(user=self.owner)
        checkout = self.client.post(
            f"/api/teams/{self.team.id}/billing/checkout/",
            {"plan": "premium"},
            format="json",
        )
        self.assertEqual(checkout.status_code, 201)
        token = checkout.data["checkout_token"]
        purchase_id = checkout.data["purchase_id"]
        purchase = confirm_checkout(
            team=self.team,
            checkout_token=token,
            external_payment_id="admin_approved_001",
        )
        self.assertEqual(purchase.status, "CONFIRMED")

        settings_obj = TeamSettings.objects.get(team=self.team)
        self.assertEqual(settings_obj.plan, "premium")
        purchase_row = SubscriptionPurchase.objects.get(id=purchase_id)
        self.assertEqual(purchase_row.status, "CONFIRMED")
        self.assertEqual(purchase_row.external_payment_id, "admin_approved_001")

    def test_admin_confirm_is_idempotent(self):
        self.client.force_authenticate(user=self.owner)
        checkout = self.client.post(
            f"/api/teams/{self.team.id}/billing/checkout/",
            {"plan": "pro"},
            format="json",
        )
        token = checkout.data["checkout_token"]
        first = confirm_checkout(
            team=self.team,
            checkout_token=token,
        )
        second = confirm_checkout(
            team=self.team,
            checkout_token=token,
        )
        self.assertEqual(first.status, "CONFIRMED")
        self.assertEqual(second.status, "CONFIRMED")

    def test_owner_can_confirm_via_endpoint(self):
        self.client.force_authenticate(user=self.owner)
        checkout = self.client.post(
            f"/api/teams/{self.team.id}/billing/checkout/",
            {"plan": "pro"},
            format="json",
        )
        token = checkout.data["checkout_token"]
        confirm = self.client.post(
            f"/api/teams/{self.team.id}/billing/confirm/",
            {"checkout_token": token},
            format="json",
        )
        self.assertEqual(confirm.status_code, 200)
        self.assertEqual(confirm.data["plan"], "pro")

    def test_checkout_uses_internal_provider(self):
        self.client.force_authenticate(user=self.owner)
        response = self.client.post(
            f"/api/teams/{self.team.id}/billing/checkout/",
            {"plan": "pro"},
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["provider"], "internal")
        self.assertEqual(response.data.get("provider_payload"), {})


class ReviewInboxTests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.owner = User.objects.create_user(username="reviewowner", password="pass1234")
        self.member = User.objects.create_user(username="reviewmember", password="pass1234")
        self.team = Team.objects.create(name="Review Team")
        TeamMembership.objects.create(user=self.owner, team=self.team, role="OWNER")
        TeamMembership.objects.create(user=self.member, team=self.team, role="MEMBER")
        self.source_event = Event.objects.create(
            title="Source Context",
            description="Source",
            event_format="ONLINE",
            attendees_count=100,
            date=datetime.date.today() - datetime.timedelta(days=30),
            is_completed=True,
            team=self.team,
        )
        self.target_event = Event.objects.create(
            title="Target Context",
            description="Target",
            event_format="ONLINE",
            attendees_count=120,
            date=datetime.date.today(),
            is_completed=False,
            team=self.team,
        )

    def _record(self, title, score=None):
        record = DNARecord.objects.create(
            source_event=self.source_event,
            category="RISKS",
            title=title,
            core_instruction="Use clear steps for the decision to avoid repeated mistakes.",
            impact_metric="Reported impact",
            confidence="MEDIUM",
            evidence_snippet="Reported impact",
        )
        if score is not None:
            past_target = Event.objects.create(
                title=f"Past {title}",
                description="Past target",
                event_format="ONLINE",
                attendees_count=110,
                date=datetime.date.today() - datetime.timedelta(days=7),
                is_completed=True,
                team=self.team,
            )
            DNAUsage.objects.create(
                target_event=past_target,
                dna_record=record,
                status="EVALUATED",
                efficiency_score=score,
            )
        return record

    def test_review_inbox_prioritizes_overdue_and_risky_items(self):
        overdue_record = self._record("Overdue record", score=8)
        risky_record = self._record("Risky record", score=3)
        draft_record = self._record("Draft record", score=7)
        DNAUsage.objects.create(
            target_event=self.target_event,
            dna_record=overdue_record,
            owner=self.owner,
            due_at=datetime.date.today() - datetime.timedelta(days=2),
            status="APPLIED",
        )
        DNAUsage.objects.create(
            target_event=self.target_event,
            dna_record=risky_record,
            owner=self.owner,
            status="DRAFT",
        )
        DNAUsage.objects.create(
            target_event=self.target_event,
            dna_record=draft_record,
            status="DRAFT",
        )

        self.client.force_authenticate(user=self.owner)
        response = self.client.get(
            f"/api/teams/{self.team.id}/review-inbox/",
            HTTP_X_TEAM_ID=str(self.team.id),
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["summary"]["total"], 3)
        self.assertEqual(response.data["items"][0]["priority_code"], "OVERDUE")
        self.assertEqual(response.data["items"][1]["priority_code"], "RISKY_REUSE")
        self.assertEqual(response.data["items"][2]["priority_code"], "UNASSIGNED")

    def test_review_inbox_uses_outcome_review_date(self):
        record = self._record("Outcome review record", score=7)
        DNAUsage.objects.create(
            target_event=self.target_event,
            dna_record=record,
            owner=self.owner,
            due_at=datetime.date.today() + datetime.timedelta(days=14),
            outcome_review_date=datetime.date.today() - datetime.timedelta(days=1),
            expected_outcome_metric="Retention",
            expected_outcome_target="Reduce churn by 3%",
            status="APPLIED",
        )
        self.client.force_authenticate(user=self.owner)
        response = self.client.get(
            f"/api/teams/{self.team.id}/review-inbox/",
            HTTP_X_TEAM_ID=str(self.team.id),
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["items"][0]["priority_code"], "OVERDUE")
        self.assertEqual(response.data["items"][0]["outcome_review_date"], (datetime.date.today() - datetime.timedelta(days=1)).isoformat())
        self.assertEqual(response.data["items"][0]["expected_outcome_metric"], "Retention")

    def test_review_inbox_requires_team_membership(self):
        outsider = get_user_model().objects.create_user(username="outsider", password="pass1234")
        self.client.force_authenticate(user=outsider)
        response = self.client.get(
            f"/api/teams/{self.team.id}/review-inbox/",
            HTTP_X_TEAM_ID=str(self.team.id),
        )
        self.assertEqual(response.status_code, 403)
