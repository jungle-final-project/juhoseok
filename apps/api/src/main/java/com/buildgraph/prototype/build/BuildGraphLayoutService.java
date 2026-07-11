package com.buildgraph.prototype.build;

import com.buildgraph.prototype.common.DbValueMapper;
import com.buildgraph.prototype.common.MockData;
import com.buildgraph.prototype.user.CurrentUserService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class BuildGraphLayoutService {
    static final String DEFAULT_LAYOUT_KEY = "DEFAULT";
    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();
    private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() {
    };
    private static final Set<String> ALLOWED_CATEGORIES = Set.of(
            "CPU", "MOTHERBOARD", "RAM", "GPU", "STORAGE", "PSU", "CASE", "COOLER", "PRICE"
    );
    // 3D 커넥터 앵커 대상 — 관계도 노드(PRICE 포함 9개)와 달리 실제 3D 글리프가 있는 8개만.
    private static final Set<String> ANCHOR_CATEGORIES = Set.of(
            "CPU", "MOTHERBOARD", "RAM", "GPU", "STORAGE", "PSU", "CASE", "COOLER"
    );
    // 실제 3D 부품 이미지 위치와 장착 안내선 편집 대상. PRICE는 실제 부품이 아니므로 제외한다.
    private static final Set<String> MOUNT_CATEGORIES = Set.of(
            "CPU", "MOTHERBOARD", "RAM", "GPU", "STORAGE", "PSU", "CASE", "COOLER"
    );
    private static final Map<String, Double> DEFAULT_MOUNT_HEIGHTS = Map.of(
            "CASE", 35.71,
            "MOTHERBOARD", 57.50,
            "CPU", 19.05,
            "STORAGE", 17.86,
            "RAM", 23.81,
            "PSU", 28.57,
            "GPU", 37.40,
            "COOLER", 26.19
    );
    private final JdbcTemplate jdbcTemplate;

    public BuildGraphLayoutService(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public Map<String, Object> getDefaultLayout() {
        SavedLayout savedLayout = savedLayout();
        if (savedLayout == null) {
            return layoutResponse("DEFAULT", defaultPositions(), Map.of(), Map.of(), null);
        }
        return layoutResponse("SAVED", mergeWithDefaults(savedLayout.positions()), savedLayout.anchors(), savedLayout.mounts(), savedLayout.updatedAt());
    }

    public Map<String, GraphPosition> resolvePositions() {
        SavedLayout savedLayout = savedLayout();
        if (savedLayout == null) {
            return defaultPositions();
        }
        return mergeWithDefaults(savedLayout.positions());
    }

    public Map<String, Object> saveDefaultLayout(Map<String, Object> request, CurrentUserService.CurrentUser admin) {
        Map<String, GraphPosition> positions = normalizePositions(request == null ? Map.of() : request);
        Map<String, GraphAnchor> anchors = normalizeAnchors(request == null ? Map.of() : request);
        Map<String, GraphMount> mounts = normalizeMounts(request == null ? Map.of() : request);
        String json = toJson(positionMap(positions));
        String anchorsJson = toJson(anchorMap(anchors));
        String mountsJson = toJson(mountMap(mounts));
        jdbcTemplate.update("""
                INSERT INTO build_graph_layouts (
                  layout_key,
                  positions_json,
                  anchors_json,
                  mounts_json,
                  created_by,
                  updated_by,
                  created_at,
                  updated_at
                )
                VALUES (?, ?::jsonb, ?::jsonb, ?::jsonb, ?, ?, now(), now())
                ON CONFLICT (layout_key) DO UPDATE
                SET positions_json = EXCLUDED.positions_json,
                    anchors_json = EXCLUDED.anchors_json,
                    mounts_json = EXCLUDED.mounts_json,
                    updated_by = EXCLUDED.updated_by,
                    updated_at = now()
                """,
                DEFAULT_LAYOUT_KEY,
                json,
                anchorsJson,
                mountsJson,
                admin.internalId(),
                admin.internalId()
        );
        return layoutResponse("SAVED", mergeWithDefaults(positions), anchors, mounts, null);
    }

    public Map<String, Object> resetDefaultLayout(CurrentUserService.CurrentUser admin) {
        jdbcTemplate.update("DELETE FROM build_graph_layouts WHERE layout_key = ?", DEFAULT_LAYOUT_KEY);
        return layoutResponse("DEFAULT", defaultPositions(), Map.of(), Map.of(), null);
    }

    private SavedLayout savedLayout() {
        return jdbcTemplate.queryForList("""
                        SELECT positions_json::text AS positions_json,
                               anchors_json::text AS anchors_json,
                               mounts_json::text AS mounts_json,
                               updated_at
                        FROM build_graph_layouts
                        WHERE layout_key = ?
                        LIMIT 1
                        """, DEFAULT_LAYOUT_KEY)
                .stream()
                .findFirst()
                .map(row -> new SavedLayout(
                        parsePositions(DbValueMapper.string(row, "positions_json")),
                        parseAnchors(DbValueMapper.string(row, "anchors_json")),
                        parseMounts(DbValueMapper.string(row, "mounts_json")),
                        DbValueMapper.timestamp(row, "updated_at")
                ))
                .orElse(null);
    }

    private static Map<String, GraphPosition> normalizePositions(Map<String, Object> request) {
        Object value = request.get("positions");
        if (!(value instanceof Map<?, ?> rawPositions)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "positions가 필요합니다.");
        }
        Map<String, GraphPosition> positions = new LinkedHashMap<>();
        for (Map.Entry<?, ?> entry : rawPositions.entrySet()) {
            String category = normalizeCategory(entry.getKey());
            if (!ALLOWED_CATEGORIES.contains(category)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "지원하지 않는 관계도 노드 category입니다.");
            }
            Map<String, Object> point = objectMap(entry.getValue());
            int x = coordinate(point.get("x"), "x");
            int y = coordinate(point.get("y"), "y");
            positions.put(category, new GraphPosition(x, y));
        }
        if (positions.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "저장할 노드 좌표가 없습니다.");
        }
        return positions;
    }

    private static String normalizeCategory(Object value) {
        if (value == null || value.toString().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "category가 필요합니다.");
        }
        return value.toString().trim().toUpperCase(Locale.ROOT);
    }

    private static int coordinate(Object value, String key) {
        if (!(value instanceof Number) && value != null) {
            try {
                double parsed = Double.parseDouble(value.toString());
                return coordinate(parsed, key);
            } catch (NumberFormatException exception) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, key + " 좌표가 숫자가 아닙니다.");
            }
        }
        return coordinate(value == null ? Double.NaN : ((Number) value).doubleValue(), key);
    }

    private static int coordinate(double value, String key) {
        if (!Double.isFinite(value) || value < 0 || value > 2400) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, key + " 좌표 범위가 올바르지 않습니다.");
        }
        return (int) Math.round(value);
    }

    private static Map<String, Object> objectMap(Object value) {
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> result = new LinkedHashMap<>();
            map.forEach((key, mapValue) -> {
                if (key != null) {
                    result.put(key.toString(), mapValue);
                }
            });
            return result;
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "좌표는 x/y 객체여야 합니다.");
    }

    private static Map<String, GraphPosition> parsePositions(String json) {
        if (json == null || json.isBlank()) {
            return Map.of();
        }
        try {
            Map<String, Object> parsed = OBJECT_MAPPER.readValue(json, MAP_TYPE);
            return normalizePositions(Map.of("positions", parsed));
        } catch (JsonProcessingException exception) {
            return Map.of();
        }
    }

    private static String toJson(Map<String, Object> value) {
        try {
            return OBJECT_MAPPER.writeValueAsString(value);
        } catch (JsonProcessingException exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "관계도 배치 저장 데이터를 만들 수 없습니다.", exception);
        }
    }

    private static Map<String, GraphPosition> mergeWithDefaults(Map<String, GraphPosition> saved) {
        Map<String, GraphPosition> merged = defaultPositions();
        merged.putAll(saved);
        return merged;
    }

    private static Map<String, GraphPosition> defaultPositions() {
        Map<String, GraphPosition> positions = new LinkedHashMap<>();
        positions.put("CPU", new GraphPosition(20, 170));
        positions.put("MOTHERBOARD", new GraphPosition(300, 36));
        positions.put("RAM", new GraphPosition(640, 56));
        positions.put("GPU", new GraphPosition(300, 270));
        positions.put("PSU", new GraphPosition(640, 250));
        positions.put("CASE", new GraphPosition(640, 440));
        positions.put("COOLER", new GraphPosition(300, 500));
        positions.put("STORAGE", new GraphPosition(20, 650));
        positions.put("PRICE", new GraphPosition(300, 660));
        return positions;
    }

    private static Map<String, Object> layoutResponse(
            String source,
            Map<String, GraphPosition> positions,
            Map<String, GraphAnchor> anchors,
            Map<String, GraphMount> mounts,
            Object updatedAt
    ) {
        return MockData.map(
                "layoutKey", DEFAULT_LAYOUT_KEY,
                "source", source,
                "positions", positionMap(positions),
                "anchors", anchorMap(anchors),
                "mounts", mountMap(mounts),
                "updatedAt", updatedAt
        );
    }

    private static Map<String, Object> positionMap(Map<String, GraphPosition> positions) {
        Map<String, Object> result = new LinkedHashMap<>();
        positions.forEach((category, position) -> result.put(category, position.toMap()));
        return result;
    }

    // anchors는 선택 필드 — 요청에 없으면 빈 맵(카드/자동 계산 폴백은 프론트에서 처리).
    private static Map<String, GraphAnchor> normalizeAnchors(Map<String, Object> request) {
        Object value = request.get("anchors");
        if (value == null) {
            return Map.of();
        }
        if (!(value instanceof Map<?, ?> rawAnchors)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "anchors는 객체여야 합니다.");
        }
        Map<String, GraphAnchor> anchors = new LinkedHashMap<>();
        for (Map.Entry<?, ?> entry : rawAnchors.entrySet()) {
            String category = normalizeCategory(entry.getKey());
            if (!ANCHOR_CATEGORIES.contains(category)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "지원하지 않는 앵커 category입니다.");
            }
            Map<String, Object> anchor = objectMap(entry.getValue());
            anchors.put(category, new GraphAnchor(anchorPoint(anchor.get("card")), anchorPoint(anchor.get("part"))));
        }
        return anchors;
    }

    private static GraphPoint anchorPoint(Object value) {
        Map<String, Object> point = objectMap(value);
        return new GraphPoint(anchorCoordinate(point.get("x"), "x"), anchorCoordinate(point.get("y"), "y"));
    }

    // 앵커는 SVG viewBox 0~100 퍼센트 좌표라 슬롯 배치(0~2400)와 범위가 다르다.
    private static int anchorCoordinate(Object value, String key) {
        if (!(value instanceof Number) && value != null) {
            try {
                return anchorCoordinate(Double.parseDouble(value.toString()), key);
            } catch (NumberFormatException exception) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, key + " 앵커 좌표가 숫자가 아닙니다.");
            }
        }
        return anchorCoordinate(value == null ? Double.NaN : ((Number) value).doubleValue(), key);
    }

    private static int anchorCoordinate(double value, String key) {
        if (!Double.isFinite(value) || value < 0 || value > 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, key + " 앵커 좌표 범위(0~100)가 올바르지 않습니다.");
        }
        return (int) Math.round(value);
    }

    private static Map<String, GraphAnchor> parseAnchors(String json) {
        if (json == null || json.isBlank()) {
            return Map.of();
        }
        try {
            Map<String, Object> parsed = OBJECT_MAPPER.readValue(json, MAP_TYPE);
            return normalizeAnchors(Map.of("anchors", parsed));
        } catch (JsonProcessingException exception) {
            return Map.of();
        }
    }

    private static Map<String, Object> anchorMap(Map<String, GraphAnchor> anchors) {
        Map<String, Object> result = new LinkedHashMap<>();
        anchors.forEach((category, anchor) -> result.put(category, anchor.toMap()));
        return result;
    }

    private static Map<String, GraphMount> normalizeMounts(Map<String, Object> request) {
        Object value = request.get("mounts");
        if (value == null) {
            return Map.of();
        }
        if (!(value instanceof Map<?, ?> rawMounts)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "mounts는 객체여야 합니다.");
        }
        Map<String, GraphMount> mounts = new LinkedHashMap<>();
        for (Map.Entry<?, ?> entry : rawMounts.entrySet()) {
            String category = normalizeCategory(entry.getKey());
            if (!MOUNT_CATEGORIES.contains(category)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "지원하지 않는 장착 영역 category입니다.");
            }
            Map<String, Object> mount = objectMap(entry.getValue());
            mounts.put(category, new GraphMount(
                    mountPart(category, mount.get("part")),
                    mountZone(category, mount.get("zone"))
            ));
        }
        return mounts;
    }

    private static GraphMountPart mountPart(String category, Object value) {
        Map<String, Object> part = objectMap(value);
        double x = mountCoordinate(part.get("x"), "x");
        double y = mountCoordinate(part.get("y"), "y");
        double w = mountSize(part.get("w"), "w");
        Double h = part.containsKey("h") ? mountSize(part.get("h"), "h") : null;
        double boundsHeight = h == null ? DEFAULT_MOUNT_HEIGHTS.get(category) : h;
        if (x + w > 100 || y + boundsHeight > 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "부품 이미지 영역이 3D scene 범위를 벗어납니다.");
        }
        return new GraphMountPart(
                x,
                y,
                w,
                h,
                optionalPartAngle(part, "rotationZ", -180.0, 180.0),
                optionalPartAngle(part, "tiltX", -30.0, 30.0),
                optionalPartAngle(part, "tiltY", -30.0, 30.0)
        );
    }

    private static double mountSize(Object value, String key) {
        double size = mountCoordinate(value, key);
        if (size <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, key + " 장착 크기는 0보다 커야 합니다.");
        }
        return size;
    }

    private static Double optionalPartAngle(Map<String, Object> part, String key, double min, double max) {
        if (!part.containsKey(key)) {
            return null;
        }
        Object value = part.get(key);
        double angle;
        if (value instanceof Number number) {
            angle = number.doubleValue();
        } else {
            try {
                angle = Double.parseDouble(String.valueOf(value));
            } catch (NumberFormatException exception) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, key + " 각도가 숫자가 아닙니다.");
            }
        }
        if (!Double.isFinite(angle) || angle < min || angle > max) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, key + " 각도 범위가 올바르지 않습니다.");
        }
        return angle;
    }

    private static GraphMountZone mountZone(String category, Object value) {
        Map<String, Object> zone = objectMap(value);
        if (zone.containsKey("slots")) {
            if (!"RAM".equals(category)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "RAM 장착 영역만 slots를 허용합니다.");
            }
            return ramMountZoneFromSlots(mountZoneSlots(zone.get("slots")));
        }
        GraphMountZone baseZone;
        if (zone.containsKey("points")) {
            baseZone = mountZoneFromPoints(mountZonePoints(zone.get("points")));
        } else {
            double x = mountCoordinate(zone.get("x"), "x");
            double y = mountCoordinate(zone.get("y"), "y");
            double w = mountCoordinate(zone.get("w"), "w");
            double h = mountCoordinate(zone.get("h"), "h");
            baseZone = mountZoneFromRect(x, y, w, h);
        }
        if ("RAM".equals(category)) {
            return ramMountZoneFromPlainZone(baseZone);
        }
        return baseZone;
    }

    private static GraphMountZone mountZoneFromPoints(List<GraphMountPoint> points) {
        double minX = points.stream().mapToDouble(GraphMountPoint::x).min().orElseThrow();
        double maxX = points.stream().mapToDouble(GraphMountPoint::x).max().orElseThrow();
        double minY = points.stream().mapToDouble(GraphMountPoint::y).min().orElseThrow();
        double maxY = points.stream().mapToDouble(GraphMountPoint::y).max().orElseThrow();
        return new GraphMountZone(minX, minY, maxX - minX, maxY - minY, points, List.of());
    }

    private static GraphMountZone mountZoneFromRect(double x, double y, double w, double h) {
        if (x + w > 100 || y + h > 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "장착 영역이 3D scene 범위를 벗어납니다.");
        }
        return new GraphMountZone(x, y, w, h, mountZoneRectPoints(x, y, w, h), List.of());
    }

    private static GraphMountZone ramMountZoneFromPlainZone(GraphMountZone zone) {
        return new GraphMountZone(zone.x(), zone.y(), zone.w(), zone.h(), zone.points(), splitRamSlots(zone));
    }

    private static GraphMountZone ramMountZoneFromSlots(List<GraphMountSlot> slots) {
        List<GraphMountSlot> sortedSlots = slots.stream()
                .sorted(Comparator.comparingInt(GraphMountSlot::slotIndex))
                .toList();
        List<GraphMountPoint> points = sortedSlots.stream()
                .flatMap(slot -> slot.points().stream())
                .toList();
        double minX = points.stream().mapToDouble(GraphMountPoint::x).min().orElseThrow();
        double maxX = points.stream().mapToDouble(GraphMountPoint::x).max().orElseThrow();
        double minY = points.stream().mapToDouble(GraphMountPoint::y).min().orElseThrow();
        double maxY = points.stream().mapToDouble(GraphMountPoint::y).max().orElseThrow();
        return new GraphMountZone(minX, minY, maxX - minX, maxY - minY, mountZoneRectPoints(minX, minY, maxX - minX, maxY - minY), sortedSlots);
    }

    private static List<GraphMountSlot> splitRamSlots(GraphMountZone zone) {
        double slotWidth = zone.w() / 4.0;
        return List.of(
                mountSlotFromRect(1, zone.x(), zone.y(), slotWidth, zone.h()),
                mountSlotFromRect(2, zone.x() + slotWidth, zone.y(), slotWidth, zone.h()),
                mountSlotFromRect(3, zone.x() + slotWidth * 2.0, zone.y(), slotWidth, zone.h()),
                mountSlotFromRect(4, zone.x() + slotWidth * 3.0, zone.y(), slotWidth, zone.h())
        );
    }

    private static GraphMountSlot mountSlotFromRect(int slotIndex, double x, double y, double w, double h) {
        return new GraphMountSlot(slotIndex, x, y, w, h, mountZoneRectPoints(x, y, w, h));
    }

    private static List<GraphMountSlot> mountZoneSlots(Object value) {
        if (!(value instanceof List<?> rawSlots)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "zone.slots는 RAM 슬롯 4개 배열이어야 합니다.");
        }
        if (rawSlots.size() != 4) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "zone.slots는 RAM 슬롯 4개만 허용합니다.");
        }
        Map<Integer, GraphMountSlot> slots = new LinkedHashMap<>();
        for (Object rawSlot : rawSlots) {
            GraphMountSlot slot = mountSlot(rawSlot);
            if (slots.put(slot.slotIndex(), slot) != null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "zone.slots slotIndex는 중복될 수 없습니다.");
            }
        }
        if (!slots.keySet().equals(Set.of(1, 2, 3, 4))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "zone.slots slotIndex는 1~4를 모두 포함해야 합니다.");
        }
        return List.copyOf(slots.values());
    }

    private static GraphMountSlot mountSlot(Object value) {
        Map<String, Object> slot = objectMap(value);
        int slotIndex = mountSlotIndex(slot.get("slotIndex"));
        GraphMountZone slotZone;
        if (slot.containsKey("points")) {
            slotZone = mountZoneFromPoints(mountZonePoints(slot.get("points")));
        } else {
            double x = mountCoordinate(slot.get("x"), "x");
            double y = mountCoordinate(slot.get("y"), "y");
            double w = mountCoordinate(slot.get("w"), "w");
            double h = mountCoordinate(slot.get("h"), "h");
            slotZone = mountZoneFromRect(x, y, w, h);
        }
        return new GraphMountSlot(slotIndex, slotZone.x(), slotZone.y(), slotZone.w(), slotZone.h(), slotZone.points());
    }

    private static int mountSlotIndex(Object value) {
        if (value instanceof Number number) {
            double numericValue = number.doubleValue();
            if (!Double.isFinite(numericValue) || numericValue != Math.rint(numericValue)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "slotIndex는 유한한 정수여야 합니다.");
            }
            return mountSlotIndex((int) numericValue);
        }
        if (value != null) {
            try {
                return mountSlotIndex(Integer.parseInt(value.toString()));
            } catch (NumberFormatException exception) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "slotIndex가 숫자가 아닙니다.");
            }
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "slotIndex가 필요합니다.");
    }

    private static int mountSlotIndex(int value) {
        if (value < 1 || value > 4) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "slotIndex는 1~4만 허용합니다.");
        }
        return value;
    }

    private static List<GraphMountPoint> mountZonePoints(Object value) {
        if (!(value instanceof List<?> rawPoints)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "zone.points는 4개 좌표 배열이어야 합니다.");
        }
        if (rawPoints.size() != 4) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "zone.points는 4개 좌표만 허용합니다.");
        }
        return rawPoints.stream()
                .map(BuildGraphLayoutService::mountPoint)
                .toList();
    }

    private static GraphMountPoint mountPoint(Object value) {
        Map<String, Object> point = objectMap(value);
        return new GraphMountPoint(
                mountCoordinate(point.get("x"), "x"),
                mountCoordinate(point.get("y"), "y")
        );
    }

    private static List<GraphMountPoint> mountZoneRectPoints(double x, double y, double w, double h) {
        return List.of(
                new GraphMountPoint(x, y),
                new GraphMountPoint(x + w, y),
                new GraphMountPoint(x + w, y + h),
                new GraphMountPoint(x, y + h)
        );
    }

    private static double mountCoordinate(Object value, String key) {
        if (!(value instanceof Number) && value != null) {
            try {
                return mountCoordinate(Double.parseDouble(value.toString()), key);
            } catch (NumberFormatException exception) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, key + " 장착 좌표가 숫자가 아닙니다.");
            }
        }
        return mountCoordinate(value == null ? Double.NaN : ((Number) value).doubleValue(), key);
    }

    private static double mountCoordinate(double value, String key) {
        if (!Double.isFinite(value) || value < 0 || value > 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, key + " 장착 좌표 범위(0~100)가 올바르지 않습니다.");
        }
        return value;
    }

    private static Map<String, GraphMount> parseMounts(String json) {
        if (json == null || json.isBlank()) {
            return Map.of();
        }
        try {
            Map<String, Object> parsed = OBJECT_MAPPER.readValue(json, MAP_TYPE);
            return normalizeMounts(Map.of("mounts", parsed));
        } catch (JsonProcessingException exception) {
            return Map.of();
        }
    }

    private static Map<String, Object> mountMap(Map<String, GraphMount> mounts) {
        Map<String, Object> result = new LinkedHashMap<>();
        mounts.forEach((category, mount) -> result.put(category, mount.toMap()));
        return result;
    }

    private record SavedLayout(
            Map<String, GraphPosition> positions,
            Map<String, GraphAnchor> anchors,
            Map<String, GraphMount> mounts,
            Object updatedAt
    ) {
    }

    public record GraphPosition(int x, int y) {
        Map<String, Object> toMap() {
            return Map.of("x", x, "y", y);
        }
    }

    public record GraphPoint(int x, int y) {
        Map<String, Object> toMap() {
            return Map.of("x", x, "y", y);
        }
    }

    public record GraphAnchor(GraphPoint card, GraphPoint part) {
        Map<String, Object> toMap() {
            return Map.of("card", card.toMap(), "part", part.toMap());
        }
    }

    public record GraphMountPart(
            double x,
            double y,
            double w,
            Double h,
            Double rotationZ,
            Double tiltX,
            Double tiltY
    ) {
        Map<String, Object> toMap() {
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("x", x);
            result.put("y", y);
            result.put("w", w);
            if (h != null) {
                result.put("h", h);
            }
            if (rotationZ != null) {
                result.put("rotationZ", rotationZ);
            }
            if (tiltX != null) {
                result.put("tiltX", tiltX);
            }
            if (tiltY != null) {
                result.put("tiltY", tiltY);
            }
            return result;
        }
    }

    public record GraphMountPoint(double x, double y) {
        Map<String, Object> toMap() {
            return Map.of("x", x, "y", y);
        }
    }

    public record GraphMountSlot(int slotIndex, double x, double y, double w, double h, List<GraphMountPoint> points) {
        Map<String, Object> toMap() {
            return Map.of(
                    "slotIndex", slotIndex,
                    "x", x,
                    "y", y,
                    "w", w,
                    "h", h,
                    "points", points.stream().map(GraphMountPoint::toMap).toList()
            );
        }
    }

    public record GraphMountZone(double x, double y, double w, double h, List<GraphMountPoint> points, List<GraphMountSlot> slots) {
        Map<String, Object> toMap() {
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("x", x);
            result.put("y", y);
            result.put("w", w);
            result.put("h", h);
            result.put("points", points.stream().map(GraphMountPoint::toMap).toList());
            if (!slots.isEmpty()) {
                result.put("slots", slots.stream().map(GraphMountSlot::toMap).toList());
            }
            return result;
        }
    }

    public record GraphMount(GraphMountPart part, GraphMountZone zone) {
        Map<String, Object> toMap() {
            return Map.of("part", part.toMap(), "zone", zone.toMap());
        }
    }
}
