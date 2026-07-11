package com.buildgraph.prototype.build;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.buildgraph.prototype.user.CurrentUserService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

class BuildGraphLayoutServiceTest {
    private static final CurrentUserService.CurrentUser ADMIN = new CurrentUserService.CurrentUser(
            2L,
            "00000000-0000-4000-8000-000000001002",
            "admin@example.com",
            "Admin User",
            "ADMIN",
            null
    );

    @Test
    void saveDefaultLayoutPersistsGpuMounts() {
        BuildGraphLayoutService service = new BuildGraphLayoutService(mock(JdbcTemplate.class));

        Map<String, Object> response = service.saveDefaultLayout(Map.of(
                "positions", Map.of("GPU", Map.of("x", 520, "y", 340)),
                "mounts", Map.of(
                        "GPU", Map.of(
                                "part", Map.of("x", 31.5, "y", 49.25, "w", 24.75),
                                "zone", Map.of("x", 28.0, "y", 47.5, "w", 28.0, "h", 13.5)
                        )
                )
        ), ADMIN);

        Map<String, Object> mounts = castMap(response.get("mounts"));
        Map<String, Object> gpu = castMap(mounts.get("GPU"));
        Map<String, Object> part = castMap(gpu.get("part"));
        Map<String, Object> zone = castMap(gpu.get("zone"));

        assertThat(part).containsEntry("x", 31.5).containsEntry("y", 49.25).containsEntry("w", 24.75);
        assertThat(zone).containsEntry("x", 28.0).containsEntry("y", 47.5).containsEntry("w", 28.0).containsEntry("h", 13.5);
        assertThat(castList(zone.get("points"))).hasSize(4);
    }

    @Test
    void saveDefaultLayoutPersistsAllPartMountsWithIndependentSizeAndOrientation() {
        BuildGraphLayoutService service = new BuildGraphLayoutService(mock(JdbcTemplate.class));
        Map<String, Object> mounts = new LinkedHashMap<>();
        for (String category : List.of("CPU", "MOTHERBOARD", "RAM", "GPU", "STORAGE", "PSU", "CASE", "COOLER")) {
            Map<String, Object> zone = "RAM".equals(category)
                    ? Map.of("x", 20.0, "y", 20.0, "w", 16.0, "h", 24.0)
                    : Map.of("x", 20.0, "y", 20.0, "w", 16.0, "h", 24.0);
            mounts.put(category, Map.of(
                    "part", Map.of(
                            "x", 20.0,
                            "y", 18.0,
                            "w", 16.0,
                            "h", 24.0,
                            "rotationZ", 18.0,
                            "tiltX", -12.0,
                            "tiltY", 8.0
                    ),
                    "zone", zone
            ));
        }

        Map<String, Object> response = service.saveDefaultLayout(Map.of(
                "positions", Map.of("CPU", Map.of("x", 120, "y", 180)),
                "mounts", mounts
        ), ADMIN);

        Map<String, Object> savedMounts = castMap(response.get("mounts"));
        assertThat(savedMounts.keySet()).containsExactlyInAnyOrder(
                "CPU", "MOTHERBOARD", "RAM", "GPU", "STORAGE", "PSU", "CASE", "COOLER"
        );
        Map<String, Object> cpuPart = castMap(castMap(savedMounts.get("CPU")).get("part"));
        assertThat(cpuPart)
                .containsEntry("h", 24.0)
                .containsEntry("rotationZ", 18.0)
                .containsEntry("tiltX", -12.0)
                .containsEntry("tiltY", 8.0);
        assertThat(castList(castMap(castMap(savedMounts.get("COOLER")).get("zone")).get("points"))).hasSize(4);
        assertThat(castList(castMap(castMap(savedMounts.get("RAM")).get("zone")).get("slots"))).hasSize(4);
    }

    @Test
    void getDefaultLayoutReparsesAllPartMountsFromJdbcRow() throws Exception {
        JdbcTemplate jdbcTemplate = mock(JdbcTemplate.class);
        BuildGraphLayoutService service = new BuildGraphLayoutService(jdbcTemplate);
        Map<String, Object> mounts = new LinkedHashMap<>();
        for (String category : List.of("CPU", "MOTHERBOARD", "RAM", "GPU", "STORAGE", "PSU", "CASE", "COOLER")) {
            mounts.put(category, Map.of(
                    "part", Map.of(
                            "x", 20.0,
                            "y", 18.0,
                            "w", 16.0,
                            "h", 24.0,
                            "rotationZ", 18.0,
                            "tiltX", -12.0,
                            "tiltY", 8.0
                    ),
                    "zone", Map.of("x", 20.0, "y", 20.0, "w", 16.0, "h", 24.0)
            ));
        }
        when(jdbcTemplate.queryForList(anyString(), eq("DEFAULT"))).thenReturn(List.of(savedLayoutRow(
                new ObjectMapper().writeValueAsString(mounts)
        )));

        Map<String, Object> response = service.getDefaultLayout();

        Map<String, Object> savedMounts = castMap(response.get("mounts"));
        assertThat(response).containsEntry("source", "SAVED");
        assertThat(savedMounts.keySet()).containsExactlyInAnyOrder(
                "CPU", "MOTHERBOARD", "RAM", "GPU", "STORAGE", "PSU", "CASE", "COOLER"
        );
        assertThat(castMap(castMap(savedMounts.get("CPU")).get("part")))
                .containsEntry("h", 24.0)
                .containsEntry("rotationZ", 18.0)
                .containsEntry("tiltX", -12.0)
                .containsEntry("tiltY", 8.0);
        assertThat(castList(castMap(castMap(savedMounts.get("RAM")).get("zone")).get("slots"))).hasSize(4);
    }

    @Test
    void getDefaultLayoutReparsesLegacyMountWithoutHeightOrOrientationFromJdbcRow() {
        JdbcTemplate jdbcTemplate = mock(JdbcTemplate.class);
        BuildGraphLayoutService service = new BuildGraphLayoutService(jdbcTemplate);
        when(jdbcTemplate.queryForList(anyString(), eq("DEFAULT"))).thenReturn(List.of(savedLayoutRow("""
                {
                  "GPU": {
                    "part": { "x": 31.5, "y": 49.25, "w": 24.75 },
                    "zone": { "x": 28.0, "y": 47.5, "w": 28.0, "h": 13.5 }
                  }
                }
                """)));

        Map<String, Object> response = service.getDefaultLayout();

        Map<String, Object> part = castMap(castMap(castMap(response.get("mounts")).get("GPU")).get("part"));
        assertThat(response).containsEntry("source", "SAVED");
        assertThat(part).containsEntry("w", 24.75);
        assertThat(part).doesNotContainKeys("h", "rotationZ", "tiltX", "tiltY");
    }

    @Test
    void saveDefaultLayoutWritesEmptyMountsJsonWhenMountsAreOmitted() {
        JdbcTemplate jdbcTemplate = mock(JdbcTemplate.class);
        BuildGraphLayoutService service = new BuildGraphLayoutService(jdbcTemplate);
        ArgumentCaptor<Object> mountsJson = ArgumentCaptor.forClass(Object.class);

        service.saveDefaultLayout(Map.of(
                "positions", Map.of("CPU", Map.of("x", 120, "y", 180))
        ), ADMIN);

        verify(jdbcTemplate).update(
                anyString(),
                eq("DEFAULT"),
                any(),
                any(),
                mountsJson.capture(),
                eq(ADMIN.internalId()),
                eq(ADMIN.internalId())
        );
        assertThat(mountsJson.getValue()).isEqualTo("{}");
    }

    @Test
    void saveDefaultLayoutAcceptsLegacyMountPartWithoutHeightOrOrientation() {
        BuildGraphLayoutService service = new BuildGraphLayoutService(mock(JdbcTemplate.class));

        Map<String, Object> response = service.saveDefaultLayout(Map.of(
                "positions", Map.of("GPU", Map.of("x", 520, "y", 340)),
                "mounts", Map.of(
                        "GPU", Map.of(
                                "part", Map.of("x", 31.5, "y", 49.25, "w", 24.75),
                                "zone", Map.of("x", 28.0, "y", 47.5, "w", 28.0, "h", 13.5)
                        )
                )
        ), ADMIN);

        Map<String, Object> part = castMap(castMap(castMap(response.get("mounts")).get("GPU")).get("part"));
        assertThat(part).containsEntry("w", 24.75);
        assertThat(part).doesNotContainKeys("h", "rotationZ", "tiltX", "tiltY");
    }

    @Test
    void saveDefaultLayoutValidatesLegacyPartBoundsWithCategoryDefaultHeight() {
        BuildGraphLayoutService service = new BuildGraphLayoutService(mock(JdbcTemplate.class));
        Map<String, Double> defaultHeights = new LinkedHashMap<>();
        defaultHeights.put("CASE", 35.71);
        defaultHeights.put("MOTHERBOARD", 57.50);
        defaultHeights.put("CPU", 19.05);
        defaultHeights.put("STORAGE", 17.86);
        defaultHeights.put("RAM", 23.81);
        defaultHeights.put("PSU", 28.57);
        defaultHeights.put("GPU", 37.40);
        defaultHeights.put("COOLER", 26.19);

        for (Map.Entry<String, Double> entry : defaultHeights.entrySet()) {
            String category = entry.getKey();
            double defaultHeight = entry.getValue();

            assertThatThrownBy(() -> service.saveDefaultLayout(legacyMountRequest(
                    category,
                    100.01 - defaultHeight
            ), ADMIN))
                    .isInstanceOf(ResponseStatusException.class)
                    .extracting("statusCode")
                    .isEqualTo(HttpStatus.BAD_REQUEST);

            Map<String, Object> response = service.saveDefaultLayout(legacyMountRequest(
                    category,
                    99.99 - defaultHeight
            ), ADMIN);
            Map<String, Object> part = castMap(castMap(castMap(response.get("mounts")).get(category)).get("part"));
            assertThat(part).doesNotContainKey("h");
        }
    }

    @Test
    void saveDefaultLayoutRejectsOutOfRangePartOrientation() {
        BuildGraphLayoutService service = new BuildGraphLayoutService(mock(JdbcTemplate.class));

        assertThatThrownBy(() -> service.saveDefaultLayout(Map.of(
                "positions", Map.of("CPU", Map.of("x", 120, "y", 180)),
                "mounts", Map.of(
                        "CPU", Map.of(
                                "part", Map.of(
                                        "x", 20.0,
                                        "y", 18.0,
                                        "w", 16.0,
                                        "h", 24.0,
                                        "rotationZ", 181.0,
                                        "tiltX", -12.0,
                                        "tiltY", 8.0
                                ),
                                "zone", Map.of("x", 20.0, "y", 20.0, "w", 16.0, "h", 24.0)
                        )
                )
        ), ADMIN))
                .isInstanceOf(ResponseStatusException.class)
                .extracting("statusCode")
                .isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void saveDefaultLayoutRejectsPartBoundsOutsideScene() {
        BuildGraphLayoutService service = new BuildGraphLayoutService(mock(JdbcTemplate.class));

        assertThatThrownBy(() -> service.saveDefaultLayout(Map.of(
                "positions", Map.of("CPU", Map.of("x", 120, "y", 180)),
                "mounts", Map.of(
                        "CPU", Map.of(
                                "part", Map.of("x", 90.0, "y", 80.0, "w", 20.0, "h", 25.0),
                                "zone", Map.of("x", 20.0, "y", 20.0, "w", 16.0, "h", 24.0)
                        )
                )
        ), ADMIN))
                .isInstanceOf(ResponseStatusException.class)
                .extracting("statusCode")
                .isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void saveDefaultLayoutRejectsRectMountZoneOutsideScene() {
        BuildGraphLayoutService service = new BuildGraphLayoutService(mock(JdbcTemplate.class));

        for (Map<String, Object> zone : List.of(
                Map.<String, Object>of("x", 90.0, "y", 20.0, "w", 11.0, "h", 24.0),
                Map.<String, Object>of("x", 20.0, "y", 90.0, "w", 16.0, "h", 11.0)
        )) {
            assertThatThrownBy(() -> service.saveDefaultLayout(Map.of(
                    "positions", Map.of("CPU", Map.of("x", 120, "y", 180)),
                    "mounts", Map.of(
                            "CPU", Map.of(
                                    "part", Map.of("x", 20.0, "y", 18.0, "w", 16.0, "h", 24.0),
                                    "zone", zone
                            )
                    )
            ), ADMIN))
                    .isInstanceOf(ResponseStatusException.class)
                    .extracting("statusCode")
                    .isEqualTo(HttpStatus.BAD_REQUEST);
        }
    }

    @Test
    void saveDefaultLayoutPersistsGpuMountZonePointsAndBoundingBox() {
        BuildGraphLayoutService service = new BuildGraphLayoutService(mock(JdbcTemplate.class));

        Map<String, Object> response = service.saveDefaultLayout(Map.of(
                "positions", Map.of("GPU", Map.of("x", 520, "y", 340)),
                "mounts", Map.of(
                        "GPU", Map.of(
                                "part", Map.of("x", 31.5, "y", 49.25, "w", 24.75),
                                "zone", Map.of(
                                        "x", 0.0,
                                        "y", 0.0,
                                        "w", 1.0,
                                        "h", 1.0,
                                        "points", List.of(
                                                Map.of("x", 28.0, "y", 48.0),
                                                Map.of("x", 54.0, "y", 46.0),
                                                Map.of("x", 56.0, "y", 61.0),
                                                Map.of("x", 30.0, "y", 63.0)
                                        )
                                )
                        )
                )
        ), ADMIN);

        Map<String, Object> zone = castMap(castMap(castMap(response.get("mounts")).get("GPU")).get("zone"));
        List<Object> points = castList(zone.get("points"));

        assertThat(zone)
                .containsEntry("x", 28.0)
                .containsEntry("y", 46.0)
                .containsEntry("w", 28.0)
                .containsEntry("h", 17.0);
        assertThat(points).hasSize(4);
        assertThat(castMap(points.get(1))).containsEntry("x", 54.0).containsEntry("y", 46.0);
    }

    @Test
    void saveDefaultLayoutPersistsRamMountSlotsAndBoundingBox() {
        BuildGraphLayoutService service = new BuildGraphLayoutService(mock(JdbcTemplate.class));

        Map<String, Object> response = service.saveDefaultLayout(Map.of(
                "positions", Map.of("RAM", Map.of("x", 430, "y", 80)),
                "mounts", Map.of(
                        "RAM", Map.of(
                                "part", Map.of("x", 52.0, "y", 30.0, "w", 15.0),
                                "zone", Map.of(
                                        "slots", List.of(
                                                ramSlot(1, 52.0, 31.0, 54.0, 31.5, 54.5, 49.0, 52.5, 48.5),
                                                ramSlot(2, 55.0, 30.5, 57.0, 31.0, 57.5, 48.5, 55.5, 48.0),
                                                ramSlot(3, 58.0, 30.0, 60.0, 30.5, 60.5, 48.0, 58.5, 47.5),
                                                ramSlot(4, 61.0, 29.5, 63.0, 30.0, 63.5, 47.5, 61.5, 47.0)
                                        )
                                )
                        )
                )
        ), ADMIN);

        Map<String, Object> zone = castMap(castMap(castMap(response.get("mounts")).get("RAM")).get("zone"));
        List<Object> slots = castList(zone.get("slots"));

        assertThat(zone)
                .containsEntry("x", 52.0)
                .containsEntry("y", 29.5)
                .containsEntry("w", 11.5)
                .containsEntry("h", 19.5);
        assertThat(castList(zone.get("points"))).hasSize(4);
        assertThat(slots).hasSize(4);
        assertThat(castMap(slots.get(0))).containsEntry("slotIndex", 1).containsEntry("x", 52.0).containsEntry("h", 18.0);
        assertThat(castMap(castList(castMap(slots.get(3)).get("points")).get(2))).containsEntry("x", 63.5).containsEntry("y", 47.5);
    }

    @Test
    void saveDefaultLayoutAcceptsAndNormalizesRectOnlyRamSlots() {
        BuildGraphLayoutService service = new BuildGraphLayoutService(mock(JdbcTemplate.class));

        Map<String, Object> response = service.saveDefaultLayout(Map.of(
                "positions", Map.of("RAM", Map.of("x", 430, "y", 80)),
                "mounts", Map.of(
                        "RAM", Map.of(
                                "part", Map.of("x", 52.0, "y", 30.0, "w", 15.0),
                                "zone", Map.of(
                                        "slots", List.of(
                                                ramRectSlot(4.0, 61.0, 30.0, 2.0, 18.0),
                                                ramRectSlot(2L, 55.0, 30.0, 2.0, 18.0),
                                                ramRectSlot(1.0F, 52.0, 30.0, 2.0, 18.0),
                                                ramRectSlot(3, 58.0, 30.0, 2.0, 18.0)
                                        )
                                )
                        )
                )
        ), ADMIN);

        Map<String, Object> zone = castMap(castMap(castMap(response.get("mounts")).get("RAM")).get("zone"));
        List<Object> slots = castList(zone.get("slots"));
        assertThat(zone)
                .containsEntry("x", 52.0)
                .containsEntry("y", 30.0)
                .containsEntry("w", 11.0)
                .containsEntry("h", 18.0);
        assertThat(slots).hasSize(4);
        assertThat(castMap(slots.get(0))).containsEntry("slotIndex", 1).containsEntry("x", 52.0).containsEntry("w", 2.0);
        assertThat(castMap(slots.get(1))).containsEntry("slotIndex", 2).containsEntry("x", 55.0);
        assertThat(castMap(slots.get(2))).containsEntry("slotIndex", 3).containsEntry("x", 58.0);
        assertThat(castMap(slots.get(3))).containsEntry("slotIndex", 4).containsEntry("x", 61.0);
        assertThat(castList(castMap(slots.get(0)).get("points"))).hasSize(4);
    }

    @Test
    void saveDefaultLayoutDerivesRamSlotsFromPlainZone() {
        BuildGraphLayoutService service = new BuildGraphLayoutService(mock(JdbcTemplate.class));

        Map<String, Object> response = service.saveDefaultLayout(Map.of(
                "positions", Map.of("RAM", Map.of("x", 430, "y", 80)),
                "mounts", Map.of(
                        "RAM", Map.of(
                                "part", Map.of("x", 52.0, "y", 30.0, "w", 16.0),
                                "zone", Map.of("x", 52.0, "y", 30.0, "w", 16.0, "h", 20.0)
                        )
                )
        ), ADMIN);

        Map<String, Object> zone = castMap(castMap(castMap(response.get("mounts")).get("RAM")).get("zone"));
        List<Object> slots = castList(zone.get("slots"));

        assertThat(slots).hasSize(4);
        assertThat(castMap(slots.get(0))).containsEntry("slotIndex", 1).containsEntry("x", 52.0).containsEntry("w", 4.0);
        assertThat(castMap(slots.get(3))).containsEntry("slotIndex", 4).containsEntry("x", 64.0).containsEntry("w", 4.0);
    }

    @Test
    void saveDefaultLayoutRejectsInvalidGpuMountZonePoints() {
        BuildGraphLayoutService service = new BuildGraphLayoutService(mock(JdbcTemplate.class));

        assertThatThrownBy(() -> service.saveDefaultLayout(Map.of(
                "positions", Map.of("GPU", Map.of("x", 520, "y", 340)),
                "mounts", Map.of(
                        "GPU", Map.of(
                                "part", Map.of("x", 31.5, "y", 49.25, "w", 24.75),
                                "zone", Map.of(
                                        "points", List.of(
                                                Map.of("x", 28.0, "y", 48.0),
                                                Map.of("x", 54.0, "y", 46.0),
                                                Map.of("x", 101.0, "y", 61.0)
                                        )
                                )
                        )
                )
        ), ADMIN))
                .isInstanceOf(ResponseStatusException.class)
                .extracting("statusCode")
                .isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void saveDefaultLayoutRejectsInvalidRamMountSlots() {
        BuildGraphLayoutService service = new BuildGraphLayoutService(mock(JdbcTemplate.class));

        assertThatThrownBy(() -> service.saveDefaultLayout(Map.of(
                "positions", Map.of("RAM", Map.of("x", 430, "y", 80)),
                "mounts", Map.of(
                        "RAM", Map.of(
                                "part", Map.of("x", 52.0, "y", 30.0, "w", 15.0),
                                "zone", Map.of(
                                        "slots", List.of(
                                                ramSlot(1, 52.0, 31.0, 54.0, 31.5, 54.5, 49.0, 52.5, 48.5),
                                                ramSlot(1, 55.0, 30.5, 57.0, 31.0, 57.5, 48.5, 55.5, 48.0),
                                                ramSlot(3, 58.0, 30.0, 60.0, 30.5, 60.5, 48.0, 58.5, 47.5),
                                                ramSlot(4, 61.0, 29.5, 63.0, 30.0, 63.5, 47.5, 61.5, 47.0)
                                        )
                                )
                        )
                )
        ), ADMIN))
                .isInstanceOf(ResponseStatusException.class)
                .extracting("statusCode")
                .isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void saveDefaultLayoutRejectsNonIntegralOrNonFiniteRamSlotIndex() {
        BuildGraphLayoutService service = new BuildGraphLayoutService(mock(JdbcTemplate.class));

        for (Number invalidSlotIndex : List.<Number>of(
                0,
                1.9,
                5,
                Double.NaN,
                Double.POSITIVE_INFINITY,
                Double.NEGATIVE_INFINITY
        )) {
            assertThatThrownBy(() -> service.saveDefaultLayout(Map.of(
                    "positions", Map.of("RAM", Map.of("x", 430, "y", 80)),
                    "mounts", Map.of(
                            "RAM", Map.of(
                                    "part", Map.of("x", 52.0, "y", 30.0, "w", 15.0),
                                    "zone", Map.of(
                                            "slots", List.of(
                                                    ramRectSlot(invalidSlotIndex, 52.0, 30.0, 2.0, 18.0),
                                                    ramRectSlot(2, 55.0, 30.0, 2.0, 18.0),
                                                    ramRectSlot(3, 58.0, 30.0, 2.0, 18.0),
                                                    ramRectSlot(4, 61.0, 30.0, 2.0, 18.0)
                                            )
                                    )
                            )
                    )
            ), ADMIN))
                    .isInstanceOf(ResponseStatusException.class)
                    .extracting("statusCode")
                    .isEqualTo(HttpStatus.BAD_REQUEST);
        }
    }

    @Test
    void saveDefaultLayoutRejectsRectRamSlotOutsideScene() {
        BuildGraphLayoutService service = new BuildGraphLayoutService(mock(JdbcTemplate.class));

        for (Map<String, Object> firstSlot : List.of(
                ramRectSlot(1, 95.0, 30.0, 6.0, 18.0),
                ramRectSlot(1, 52.0, 95.0, 2.0, 6.0)
        )) {
            assertThatThrownBy(() -> service.saveDefaultLayout(Map.of(
                    "positions", Map.of("RAM", Map.of("x", 430, "y", 80)),
                    "mounts", Map.of(
                            "RAM", Map.of(
                                    "part", Map.of("x", 52.0, "y", 30.0, "w", 15.0),
                                    "zone", Map.of(
                                            "slots", List.of(
                                                    firstSlot,
                                                    ramRectSlot(2, 55.0, 30.0, 2.0, 18.0),
                                                    ramRectSlot(3, 58.0, 30.0, 2.0, 18.0),
                                                    ramRectSlot(4, 61.0, 30.0, 2.0, 18.0)
                                            )
                                    )
                            )
                    )
            ), ADMIN))
                    .isInstanceOf(ResponseStatusException.class)
                    .extracting("statusCode")
                    .isEqualTo(HttpStatus.BAD_REQUEST);
        }
    }

    @Test
    void saveDefaultLayoutRejectsGpuMountSlots() {
        BuildGraphLayoutService service = new BuildGraphLayoutService(mock(JdbcTemplate.class));

        assertThatThrownBy(() -> service.saveDefaultLayout(Map.of(
                "positions", Map.of("GPU", Map.of("x", 520, "y", 340)),
                "mounts", Map.of(
                        "GPU", Map.of(
                                "part", Map.of("x", 31.5, "y", 49.25, "w", 24.75),
                                "zone", Map.of(
                                        "x", 28.0,
                                        "y", 47.5,
                                        "w", 28.0,
                                        "h", 13.5,
                                        "slots", List.of(ramSlot(1, 28.0, 47.5, 35.0, 47.5, 35.0, 61.0, 28.0, 61.0))
                                )
                        )
                )
        ), ADMIN))
                .isInstanceOf(ResponseStatusException.class)
                .extracting("statusCode")
                .isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void saveDefaultLayoutRejectsPricePseudoNodeAsMountCategory() {
        BuildGraphLayoutService service = new BuildGraphLayoutService(mock(JdbcTemplate.class));

        assertThatThrownBy(() -> service.saveDefaultLayout(Map.of(
                "positions", Map.of("GPU", Map.of("x", 520, "y", 340)),
                "mounts", Map.of(
                        "PRICE", Map.of(
                                "part", Map.of("x", 31.5, "y", 49.25, "w", 24.75),
                                "zone", Map.of("x", 28.0, "y", 47.5, "w", 28.0, "h", 13.5)
                        )
                )
        ), ADMIN))
                .isInstanceOf(ResponseStatusException.class)
                .extracting("statusCode")
                .isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> castMap(Object value) {
        return (Map<String, Object>) value;
    }

    @SuppressWarnings("unchecked")
    private static List<Object> castList(Object value) {
        return (List<Object>) value;
    }

    private static Map<String, Object> ramSlot(
            int slotIndex,
            double x1,
            double y1,
            double x2,
            double y2,
            double x3,
            double y3,
            double x4,
            double y4
    ) {
        return Map.of(
                "slotIndex", slotIndex,
                "points", List.of(
                        Map.of("x", x1, "y", y1),
                        Map.of("x", x2, "y", y2),
                        Map.of("x", x3, "y", y3),
                        Map.of("x", x4, "y", y4)
                )
        );
    }

    private static Map<String, Object> ramRectSlot(Object slotIndex, double x, double y, double w, double h) {
        return Map.of(
                "slotIndex", slotIndex,
                "x", x,
                "y", y,
                "w", w,
                "h", h
        );
    }

    private static Map<String, Object> savedLayoutRow(String mountsJson) {
        return Map.of(
                "positions_json", "{\"CPU\":{\"x\":120,\"y\":180}}",
                "anchors_json", "{}",
                "mounts_json", mountsJson,
                "updated_at", "2026-07-03T00:00:00Z"
        );
    }

    private static Map<String, Object> legacyMountRequest(String category, double y) {
        return Map.of(
                "positions", Map.of("CPU", Map.of("x", 120, "y", 180)),
                "mounts", Map.of(
                        category, Map.of(
                                "part", Map.of("x", 20.0, "y", y, "w", 16.0),
                                "zone", Map.of("x", 20.0, "y", 20.0, "w", 16.0, "h", 24.0)
                        )
                )
        );
    }
}
