import unittest
from unittest.mock import Mock, patch

from PIL import Image

from auto_publisher import (
    filter_relevant_keywords,
    normalize_slides,
    validate_article_language,
    classify_cricapi_match,
    classify_news_category,
    _cricbuzz_match_date,
    _is_completed_cricbuzz_match,
    _match_priority,
    fetch_cricbuzz_live_and_scorecard,
    build_gemini_prompt,
    summarize_cricapi_matches,
    prioritize_by_trends,
    pick_targets_for_run,
    is_expired_match_archive,
    _encode_webp,
    _rapidapi_get,
    RapidAPIRequestError,
)


class EditorialGuardTests(unittest.TestCase):

    def test_all_category_fallback_classifier_maps_common_topics(self):
        self.assertEqual(classify_news_category("Parliament election campaign begins"), "Bharat Plus")
        self.assertEqual(classify_news_category("Sensex stock market rises"), "Bharat Plus")
        self.assertEqual(classify_news_category("ISRO space research mission"), "Bharat Plus")
        self.assertEqual(classify_news_category("Bollywood actor announces new film"), "Bharat Plus")
        self.assertEqual(classify_news_category("India cricket team wins match"), "Cricket")

    def test_all_category_fallback_classifier_has_safe_other_default(self):
        self.assertEqual(classify_news_category("Unclassified local headline"), "Bharat Plus")


    def test_gemini_prompt_requires_four_event_specific_image_scenes(self):
        prompt = build_gemini_prompt(
            {"category": "Bharat Plus", "title": "ISRO launches a new Earth observation satellite",
             "summary": "The satellite was launched from the spaceport."},
            "", "HINDI"
        )
        self.assertIn('"image_prompts": Array of EXACTLY 4', prompt)
        self.assertIn("directly visualizes THIS source headline and summary", prompt)
        self.assertIn("three vertical story images", prompt)
        self.assertIn("not a generic category illustration", prompt)

    def test_gemini_prompt_requires_distinct_story_scenes(self):
        prompt = build_gemini_prompt(
            {"category": "Cricket", "title": "India batter scores a century in the final",
             "summary": "The batter scored a century in the final."},
            "", "HINDI"
        )
        self.assertIn("each a different visual moment/aspect of the SAME event", prompt)
        self.assertIn("Never guess a jersey number", prompt)

    def test_rapidapi_403_is_a_hard_error_not_a_silent_empty_result(self):
        response = Mock()
        response.status_code = 403
        response.content = b'{"message":"Forbidden"}'
        with patch("auto_publisher.requests.get", return_value=response):
            with self.assertRaisesRegex(RapidAPIRequestError, "HTTP 403"):
                _rapidapi_get("/matches/v1/live", "test-key")


    def test_rapidapi_429_retries_with_backoff_then_returns_json(self):
        first = Mock(status_code=429, content=b"rate limited", headers={})
        second = Mock(status_code=200, content=b'{"ok":true}', headers={})
        second.json.return_value = {"ok": True}
        with patch("auto_publisher._last_rapidapi_request_at", None), \
             patch("auto_publisher.time.monotonic", return_value=100.0), \
             patch("auto_publisher.time.sleep") as sleep, \
             patch("auto_publisher.requests.get", side_effect=[first, second]) as get:
            self.assertEqual(_rapidapi_get("/matches/v1/live", "test-key"), {"ok": True})
            self.assertEqual(get.call_count, 2)
            self.assertIn(2.0, [call.args[0] for call in sleep.call_args_list])

    def test_rapidapi_429_after_retries_is_a_hard_error(self):
        limited = Mock(status_code=429, content=b"rate limited", headers={})
        with patch("auto_publisher._last_rapidapi_request_at", None), \
             patch("auto_publisher.time.monotonic", return_value=100.0), \
             patch("auto_publisher.time.sleep"), \
             patch("auto_publisher.requests.get", return_value=limited) as get:
            with self.assertRaisesRegex(RapidAPIRequestError, "HTTP 429"):
                _rapidapi_get("/matches/v1/recent", "test-key")
            self.assertEqual(get.call_count, 3)

    def test_rapidapi_204_is_treated_as_a_valid_empty_response(self):
        response = Mock()
        response.status_code = 204
        response.content = b""
        with patch("auto_publisher.requests.get", return_value=response):
            self.assertIsNone(_rapidapi_get("/matches/v1/live", "test-key"))

    def test_google_news_requires_a_matching_india_trend(self):
        items = [
            {"title": "Virat Kohli returns to cricket action", "summary": "India cricket update"},
            {"title": "Unrelated domestic cricket report", "summary": "Local tournament"},
        ]
        selected = prioritize_by_trends(items, ["Virat Kohli"])
        self.assertEqual([item["title"] for item in selected], ["Virat Kohli returns to cricket action"])

    def test_google_news_publishes_nothing_without_trend_matches(self):
        items = [{"title": "Unrelated cricket report", "summary": "No matching trend"}]
        self.assertEqual(prioritize_by_trends(items, ["Bollywood actor"]), [])

    def test_bharat_plus_fallback_uses_fresh_items_without_trend_match(self):
        items = [{"title": "Fresh national update"}, {"title": "Fresh business update"}]
        trend_ranked = prioritize_by_trends(items, ["unrelated trend"])
        fallback_candidates = trend_ranked or items
        self.assertEqual(len(fallback_candidates), 2)

    def test_candidate_queue_keeps_multiple_fresh_items_for_retry_after_bad_draft(self):
        items = [
            {"title": "First story", "source_hash": "one"},
            {"title": "Second story", "source_hash": "two"},
            {"title": "Third story", "source_hash": "three"},
        ]
        with patch("auto_publisher.post_exists_by_hash", side_effect=[False, False, False]):
            selected = pick_targets_for_run("a", "d", "t", items, max_candidates=2)
        self.assertEqual([item["title"] for item in selected], ["First story", "Second story"])

    def test_candidate_queue_skips_existing_duplicates_and_keeps_next_story(self):
        items = [
            {"title": "Already published", "source_hash": "old"},
            {"title": "Fresh story", "source_hash": "new"},
        ]
        with patch("auto_publisher.post_exists_by_hash", side_effect=[True, False]):
            selected = pick_targets_for_run("a", "d", "t", items, max_candidates=5)
        self.assertEqual([item["title"] for item in selected], ["Fresh story"])

    def test_google_news_matches_distinctive_player_name_variant(self):
        items = [
            {"title": "Kohli returns to training ahead of the series", "summary": "Cricket update"},
            {"title": "Domestic cricket fixture announced", "summary": "India cricket news"},
        ]
        selected = prioritize_by_trends(items, ["Virat Kohli"])
        self.assertEqual([item["title"] for item in selected], ["Kohli returns to training ahead of the series"])

    def test_google_news_does_not_match_common_single_word(self):
        items = [{"title": "Australia prepare for cricket series", "summary": "Squad update"}]
        self.assertEqual(prioritize_by_trends(items, ["Australia cricket"]), [])

    def test_google_news_matches_two_meaningful_trend_tokens(self):
        items = [{"title": "Australia announce squad for Border-Gavaskar series", "summary": "Team selection"}]
        selected = prioritize_by_trends(items, ["Australia squad announcement"])
        self.assertEqual(len(selected), 1)

    def test_google_news_does_not_match_generic_words_alone(self):
        items = [{"title": "India cricket match latest update", "summary": "Teams prepare"}]
        self.assertEqual(prioritize_by_trends(items, ["India cricket latest"]), [])

    def test_match_archive_expires_only_after_30_days(self):
        now = __import__("datetime").datetime(2027, 1, 1, tzinfo=__import__("datetime").timezone.utc)
        self.assertTrue(is_expired_match_archive("2026-11-30T00:00:00Z", now=now))
        self.assertFalse(is_expired_match_archive("2026-12-15T00:00:00Z", now=now))

    def test_invalid_match_archive_timestamp_is_never_deleted(self):
        self.assertFalse(is_expired_match_archive("not-a-date"))

    def test_pillow_webp_keeps_exact_landscape_dimensions_and_under_100kb(self):
        source = Image.new("RGB", (1024, 1024), (40, 110, 160))
        encoded = _encode_webp(source, 1200, 675)
        self.assertEqual((encoded["width"], encoded["height"]), (1200, 675))
        self.assertLessEqual(len(encoded["data"]), 100 * 1024)
        self.assertTrue(encoded["data"].startswith(b"RIFF"))

    def test_pillow_webp_keeps_exact_vertical_dimensions_and_under_100kb(self):
        source = Image.new("RGB", (1024, 1024), (90, 75, 55))
        encoded = _encode_webp(source, 720, 1280)
        self.assertEqual((encoded["width"], encoded["height"]), (720, 1280))
        self.assertLessEqual(len(encoded["data"]), 100 * 1024)
        self.assertTrue(encoded["data"].startswith(b"RIFF"))

    def test_cricbuzz_match_date_uses_india_local_date_from_epoch_milliseconds(self):
        # 2027-01-03 00:15 IST = 2027-01-02 18:45 UTC
        match = {"matchInfo": {"startDate": 1798915500000}}
        self.assertEqual(_cricbuzz_match_date(match).isoformat(), "2027-01-03")

    def test_cricbuzz_completed_match_requires_completed_state_or_result(self):
        self.assertTrue(_is_completed_cricbuzz_match({"matchInfo": {"state": "Complete"}}))
        self.assertTrue(_is_completed_cricbuzz_match({"matchInfo": {"status": "India won by 6 wickets"}}))
        self.assertFalse(_is_completed_cricbuzz_match({"matchInfo": {"state": "In Progress", "status": "India need 20 runs"}}))

    def test_cricbuzz_priority_prefers_india_and_major_tournaments(self):
        india = {"matchInfo": {"team1": {"teamName": "India"}, "team2": {"teamName": "Australia"}, "seriesName": "Bilateral T20I"}}
        club = {"matchInfo": {"team1": {"teamName": "Local XI"}, "team2": {"teamName": "Club XI"}, "seriesName": "Club League"}}
        self.assertGreater(_match_priority(india), _match_priority(club))

    def test_cricapi_classifies_live_match_from_flags(self):
        self.assertEqual(classify_cricapi_match({"matchStarted": True, "matchEnded": False}), "live")

    def test_cricapi_classifies_recent_match_from_flags(self):
        self.assertEqual(classify_cricapi_match({"matchStarted": True, "matchEnded": True}), "recent")

    def test_cricapi_classifies_upcoming_match_from_flags(self):
        self.assertEqual(classify_cricapi_match({"matchStarted": False, "matchEnded": False}), "upcoming")

    def test_cricapi_status_text_fallback(self):
        self.assertEqual(classify_cricapi_match({"status": "Australia won by 5 wickets"}), "recent")
        self.assertEqual(classify_cricapi_match({"status": "Match not started"}), "upcoming")

    def test_cricapi_summary_separates_live_recent_upcoming(self):
        result = summarize_cricapi_matches([
            {"matchStarted": True, "matchEnded": False},
            {"matchStarted": True, "matchEnded": True},
            {"matchStarted": False, "matchEnded": False},
        ])
        self.assertEqual(len(result["live"]), 1)
        self.assertEqual(len(result["recent"]), 1)
        self.assertEqual(len(result["upcoming"]), 1)

    def test_upcoming_only_does_not_qualify_for_cricbuzz_gate(self):
        result = summarize_cricapi_matches([{"matchStarted": False, "matchEnded": False}])
        self.assertFalse(result["live"] or result["recent"])

    def test_live_or_recent_qualifies_for_cricbuzz_gate(self):
        live = summarize_cricapi_matches([{"matchStarted": True, "matchEnded": False}])
        recent = summarize_cricapi_matches([{"matchStarted": True, "matchEnded": True}])
        self.assertTrue(live["live"] or live["recent"])
        self.assertTrue(recent["live"] or recent["recent"])

    def test_unrelated_player_with_shared_surname_is_removed(self):
        title = "Nathan Smith's landmark year capped with major cricket records"
        candidates = [
            "Nathan Smith latest records 2026",
            "Steve Smith overtakes Allan Border",
            "Nathan Smith New Zealand cricket",
        ]
        filtered = filter_relevant_keywords(title, candidates)
        self.assertIn("Nathan Smith latest records 2026", filtered)
        self.assertIn("Nathan Smith New Zealand cricket", filtered)
        self.assertNotIn("Steve Smith overtakes Allan Border", filtered)

    def test_seven_slides_are_rejected_instead_of_padded(self):
        slides = [{"heading": "मुख्य बात", "caption": "यह तथ्य स्रोत में दिया गया है।"}] * 7
        with self.assertRaises(RuntimeError):
            normalize_slides(slides, "शीर्षक", "hi")

    def test_eight_slides_are_accepted(self):
        slides = [
            {"heading": f"मुख्य बात {i}", "caption": f"यह जानकारी {i} स्रोत पर आधारित है।"}
            for i in range(1, 9)
        ]
        self.assertEqual(len(normalize_slides(slides, "शीर्षक", "hi")), 8)

    def test_slide_text_over_200_characters_is_rejected(self):
        slides = [
            {"heading": f"स्लाइड {i}", "caption": "क" * 201}
            for i in range(1, 9)
        ]
        with self.assertRaises(RuntimeError):
            normalize_slides(slides, "शीर्षक", "hi")

    def test_slide_text_under_200_characters_is_accepted(self):
        slides = [
            {"heading": f"मुख्य बात {i}", "caption": "यह जानकारी स्रोत के अनुसार पाठकों के लिए स्पष्ट रूप से दी गई है।"}
            for i in range(1, 9)
        ]
        self.assertEqual(len(normalize_slides(slides, "शीर्षक", "hi")), 8)

    def test_hindi_article_with_untranslated_english_fragment_is_rejected(self):
        hindi = "भारत क्रिकेट खिलाड़ी रिकॉर्ड और प्रदर्शन की जानकारी " * 60
        content = "<p>" + hindi + " Nathan Smith's landmark year capped with " + "</p>"
        with self.assertRaises(RuntimeError):
            validate_article_language(content, "hi")

    def test_clean_hindi_article_passes_language_guard(self):
        content = "<p>" + ("भारत क्रिकेट खिलाड़ी रिकॉर्ड और प्रदर्शन की जानकारी " * 65) + "</p>"
        validate_article_language(content, "hi")

    def test_two_word_english_fragment_is_rejected_in_hindi(self):
        content = "<p>" + ("भारत क्रिकेट खिलाड़ी रिकॉर्ड और प्रदर्शन की जानकारी " * 60) + "to Australia" + "</p>"
        with self.assertRaises(RuntimeError):
            validate_article_language(content, "hi")

    def test_ai_prompt_artifact_is_rejected(self):
        content = "<p>" + ("भारत क्रिकेट खिलाड़ी रिकॉर्ड और प्रदर्शन की जानकारी " * 60) + "Google Trends" + "</p>"
        with self.assertRaises(RuntimeError):
            validate_article_language(content, "hi")

    def test_article_below_120_words_is_rejected(self):
        content = "<p>" + ("News details explain the confirmed development clearly to readers. " * 13) + "</p>"
        with self.assertRaises(RuntimeError):
            validate_article_language(content, "en")

    def test_article_above_120_words_passes_length_guard(self):
        content = "<p>" + ("News details explain the confirmed development clearly to readers. " * 14) + "</p>"
        validate_article_language(content, "en")

    def test_clean_english_article_passes_language_guard(self):
        content = "<p>" + ("This is a clear and factual English news report about the source story. " * 45) + "</p>"
        validate_article_language(content, "en")


    def test_match_priority_reads_nested_cricbuzz_team_names(self):
        match = {"matchInfo": {
            "team1": {"teamName": "India", "teamSName": "IND"},
            "team2": {"teamName": "Australia", "teamSName": "AUS"},
            "seriesName": "International T20I",
        }}
        self.assertGreaterEqual(_match_priority(match), 165)

    def test_completed_today_match_in_live_feed_is_not_missed(self):
        from datetime import datetime
        from zoneinfo import ZoneInfo
        today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
        start = datetime.combine(today, datetime.min.time(), tzinfo=ZoneInfo("Asia/Kolkata"))
        epoch_ms = int(start.timestamp() * 1000)
        live_match = {"matchInfo": {
            "matchId": 987654,
            "startDate": str(epoch_ms),
            "state": "Complete",
            "status": "India won by 6 wickets",
            "team1": {"teamName": "India"},
            "team2": {"teamName": "Australia"},
            "seriesName": "India vs Australia T20I",
            "matchDesc": "1st T20I",
        }}
        with patch("auto_publisher._rapidapi_get", side_effect=[
            {"typeMatches": []},
            {"matches": [live_match]},
            {"scorecard": {"scoreCard": [{"inningsId": 1}]}},
        ]):
            matches, record = fetch_cricbuzz_live_and_scorecard("test-key")
        self.assertEqual(len(matches), 1)
        self.assertIsNotNone(record)
        self.assertEqual(record["match_id"], "987654")
        self.assertEqual(record["match_state"], "completed_today")


if __name__ == "__main__":
    unittest.main()
