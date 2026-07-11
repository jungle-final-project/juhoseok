import unittest

import yaml

from tools import validate_openapi


class ValidateOpenApiContractTest(unittest.TestCase):
    def test_ai_build_mvp_paths_are_required(self) -> None:
        for path in [
            "/api/ai/build-chat",
            "/api/quote-drafts/current/apply-ai-build",
        ]:
            with self.subTest(path=path):
                self.assertIn(path, validate_openapi.REQUIRED_PATHS)

    def test_ai_build_mvp_request_schemas_are_checked(self) -> None:
        self.assertEqual(
            validate_openapi.POST_JSON_REQUEST_SCHEMAS.get("/api/ai/build-chat"),
            "AiBuildChatRequest",
        )
        self.assertEqual(
            validate_openapi.PUT_JSON_REQUEST_SCHEMAS.get(
                "/api/quote-drafts/current/apply-ai-build"
            ),
            "AiBuildApplyRequest",
        )

    def test_ai_build_mvp_schemas_are_required(self) -> None:
        for schema_name in [
            "AiBuildChatRequest",
            "AiBuildChatResponse",
            "AiBuildApplyRequest",
            "QuoteDraftDto",
        ]:
            with self.subTest(schema_name=schema_name):
                self.assertIn(schema_name, validate_openapi.REQUIRED_SCHEMAS)

    def test_build_graph_mount_save_schema_accepts_normalizable_zone_inputs(self) -> None:
        document = yaml.safe_load(validate_openapi.OPENAPI_PATH.read_text())
        schemas = document["components"]["schemas"]

        save_mounts_ref = schemas["BuildGraphLayoutSaveRequest"]["properties"]["mounts"]["$ref"]
        self.assertEqual(
            save_mounts_ref,
            "#/components/schemas/BuildGraphLayoutMountsSaveDto",
        )
        self.assertEqual(
            schemas["BuildGraphLayoutMountZoneSaveDto"]["anyOf"],
            [
                {"required": ["x", "y", "w", "h"]},
                {"required": ["points"]},
                {"required": ["slots"]},
            ],
        )
        slot_save_schema = schemas["BuildGraphLayoutMountSlotSaveDto"]
        self.assertEqual(set(slot_save_schema["required"]), {"slotIndex"})
        self.assertEqual(
            slot_save_schema["anyOf"],
            [
                {"required": ["x", "y", "w", "h"]},
                {"required": ["points"]},
            ],
        )


if __name__ == "__main__":
    unittest.main()
