package com.buildgraph.prototype.build;

import com.buildgraph.prototype.common.DbValueMapper;
import com.buildgraph.prototype.common.MockData;
import com.buildgraph.prototype.user.CurrentUserService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.LinkedHashMap;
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
    static final String SLOT_BOARD_LAYOUT_KEY = "SLOT_BOARD_DEFAULT";
    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();
    private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() {
    };
    private static final Set<String> ALLOWED_CATEGORIES = Set.of(
            "CPU", "MOTHERBOARD", "RAM", "GPU", "STORAGE", "PSU", "CASE", "COOLER", "PRICE"
    );
    private final JdbcTemplate jdbcTemplate;

    public BuildGraphLayoutService(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public Map<String, Object> getDefaultLayout() {
        SavedLayout savedLayout = savedLayout(DEFAULT_LAYOUT_KEY);
        if (savedLayout == null) {
            return layoutResponse("DEFAULT", defaultPositions(), null);
        }
        return layoutResponse("SAVED", mergeWithDefaults(savedLayout.positions()), savedLayout.updatedAt());
    }

    public Map<String, GraphPosition> resolvePositions() {
        SavedLayout savedLayout = savedLayout(DEFAULT_LAYOUT_KEY);
        if (savedLayout == null) {
            return defaultPositions();
        }
        return mergeWithDefaults(savedLayout.positions());
    }

    public Map<String, Object> saveDefaultLayout(Map<String, Object> request, CurrentUserService.CurrentUser admin) {
        Map<String, GraphPosition> positions = normalizePositions(request == null ? Map.of() : request);
        String json = toJson(positionMap(positions));
        jdbcTemplate.update("""
                INSERT INTO build_graph_layouts (
                  layout_key,
                  positions_json,
                  created_by,
                  updated_by,
                  created_at,
                  updated_at
                )
                VALUES (?, ?::jsonb, ?, ?, now(), now())
                ON CONFLICT (layout_key) DO UPDATE
                SET positions_json = EXCLUDED.positions_json,
                    updated_by = EXCLUDED.updated_by,
                    updated_at = now()
                """,
                DEFAULT_LAYOUT_KEY,
                json,
                admin.internalId(),
                admin.internalId()
        );
        return layoutResponse("SAVED", mergeWithDefaults(positions), null);
    }

    public Map<String, Object> resetDefaultLayout(CurrentUserService.CurrentUser admin) {
        jdbcTemplate.update("DELETE FROM build_graph_layouts WHERE layout_key = ?", DEFAULT_LAYOUT_KEY);
        return layoutResponse("DEFAULT", defaultPositions(), null);
    }

    public Map<String, Object> getDefaultSlotBoardLayout() {
        SavedSlotBoardLayout savedLayout = savedSlotBoardLayout();
        if (savedLayout == null) {
            return slotBoardLayoutResponse("DEFAULT", defaultSlotBoardPositions(), null);
        }
        return slotBoardLayoutResponse("SAVED", mergeWithDefaultSlotBoardPositions(savedLayout.positions()), savedLayout.updatedAt());
    }

    public Map<String, Object> saveDefaultSlotBoardLayout(Map<String, Object> request, CurrentUserService.CurrentUser admin) {
        Map<String, SlotBoardPosition> positions = normalizeSlotBoardPositions(request == null ? Map.of() : request);
        String json = toJson(slotBoardPositionMap(positions));
        jdbcTemplate.update("""
                INSERT INTO build_graph_layouts (
                  layout_key,
                  positions_json,
                  created_by,
                  updated_by,
                  created_at,
                  updated_at
                )
                VALUES (?, ?::jsonb, ?, ?, now(), now())
                ON CONFLICT (layout_key) DO UPDATE
                SET positions_json = EXCLUDED.positions_json,
                    updated_by = EXCLUDED.updated_by,
                    updated_at = now()
                """,
                SLOT_BOARD_LAYOUT_KEY,
                json,
                admin.internalId(),
                admin.internalId()
        );
        return slotBoardLayoutResponse("SAVED", mergeWithDefaultSlotBoardPositions(positions), null);
    }

    public Map<String, Object> resetDefaultSlotBoardLayout(CurrentUserService.CurrentUser admin) {
        jdbcTemplate.update("DELETE FROM build_graph_layouts WHERE layout_key = ?", SLOT_BOARD_LAYOUT_KEY);
        return slotBoardLayoutResponse("DEFAULT", defaultSlotBoardPositions(), null);
    }

    private SavedLayout savedLayout(String layoutKey) {
        return jdbcTemplate.queryForList("""
                        SELECT positions_json::text AS positions_json,
                               updated_at
                        FROM build_graph_layouts
                        WHERE layout_key = ?
                        LIMIT 1
                        """, layoutKey)
                .stream()
                .findFirst()
                .map(row -> new SavedLayout(
                        parsePositions(DbValueMapper.string(row, "positions_json")),
                        DbValueMapper.timestamp(row, "updated_at")
                ))
                .orElse(null);
    }

    private SavedSlotBoardLayout savedSlotBoardLayout() {
        return jdbcTemplate.queryForList("""
                        SELECT positions_json::text AS positions_json,
                               updated_at
                        FROM build_graph_layouts
                        WHERE layout_key = ?
                        LIMIT 1
                        """, SLOT_BOARD_LAYOUT_KEY)
                .stream()
                .findFirst()
                .map(row -> new SavedSlotBoardLayout(
                        parseSlotBoardPositions(DbValueMapper.string(row, "positions_json")),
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

    private static Map<String, SlotBoardPosition> normalizeSlotBoardPositions(Map<String, Object> request) {
        Object value = request.get("positions");
        if (!(value instanceof Map<?, ?> rawPositions)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "positions가 필요합니다.");
        }
        Map<String, SlotBoardPosition> positions = new LinkedHashMap<>();
        for (Map.Entry<?, ?> entry : rawPositions.entrySet()) {
            String category = normalizeCategory(entry.getKey());
            if (!ALLOWED_CATEGORIES.contains(category) || "PRICE".equals(category)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "지원하지 않는 조립 보드 슬롯 category입니다.");
            }
            Map<String, Object> rect = objectMap(entry.getValue());
            double x = percentCoordinate(rect.get("x"), "x");
            double y = percentCoordinate(rect.get("y"), "y");
            double width = percentSize(rect.get("width"), "width");
            double height = percentSize(rect.get("height"), "height");
            if (x + width > 100 || y + height > 100) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "슬롯 좌표가 조립 보드 범위를 벗어납니다.");
            }
            positions.put(category, new SlotBoardPosition(x, y, width, height));
        }
        if (positions.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "저장할 슬롯 좌표가 없습니다.");
        }
        return positions;
    }

    private static Map<String, SlotBoardPosition> parseSlotBoardPositions(String json) {
        if (json == null || json.isBlank()) {
            return Map.of();
        }
        try {
            Map<String, Object> parsed = OBJECT_MAPPER.readValue(json, MAP_TYPE);
            return normalizeSlotBoardPositions(Map.of("positions", parsed));
        } catch (JsonProcessingException | ResponseStatusException exception) {
            return Map.of();
        }
    }

    private static double percentCoordinate(Object value, String key) {
        double parsed = doubleValue(value, key);
        if (!Double.isFinite(parsed) || parsed < 0 || parsed > 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, key + " 좌표 범위가 올바르지 않습니다.");
        }
        return roundPercent(parsed);
    }

    private static double percentSize(Object value, String key) {
        double parsed = doubleValue(value, key);
        if (!Double.isFinite(parsed) || parsed <= 0 || parsed > 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, key + " 크기 범위가 올바르지 않습니다.");
        }
        return roundPercent(parsed);
    }

    private static double doubleValue(Object value, String key) {
        if (value instanceof Number number) {
            return number.doubleValue();
        }
        if (value != null) {
            try {
                return Double.parseDouble(value.toString());
            } catch (NumberFormatException exception) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, key + " 값이 숫자가 아닙니다.");
            }
        }
        return Double.NaN;
    }

    private static double roundPercent(double value) {
        return Math.round(value * 10.0) / 10.0;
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

    private static Map<String, SlotBoardPosition> mergeWithDefaultSlotBoardPositions(Map<String, SlotBoardPosition> saved) {
        Map<String, SlotBoardPosition> merged = defaultSlotBoardPositions();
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

    private static Map<String, SlotBoardPosition> defaultSlotBoardPositions() {
        Map<String, SlotBoardPosition> positions = new LinkedHashMap<>();
        positions.put("CASE", new SlotBoardPosition(1.5, 1.5, 97, 97));
        positions.put("COOLER", new SlotBoardPosition(4, 4, 58, 13));
        positions.put("MOTHERBOARD", new SlotBoardPosition(7, 22, 86, 58));
        positions.put("CPU", new SlotBoardPosition(14, 32, 17, 17));
        positions.put("RAM", new SlotBoardPosition(39, 30, 17, 29));
        positions.put("GPU", new SlotBoardPosition(8, 64, 82, 13));
        positions.put("STORAGE", new SlotBoardPosition(12, 52, 30, 9));
        positions.put("PSU", new SlotBoardPosition(4, 86, 38, 11));
        return positions;
    }

    private static Map<String, Object> layoutResponse(String source, Map<String, GraphPosition> positions, Object updatedAt) {
        return MockData.map(
                "layoutKey", DEFAULT_LAYOUT_KEY,
                "source", source,
                "positions", positionMap(positions),
                "updatedAt", updatedAt
        );
    }

    private static Map<String, Object> slotBoardLayoutResponse(String source, Map<String, SlotBoardPosition> positions, Object updatedAt) {
        return MockData.map(
                "layoutKey", SLOT_BOARD_LAYOUT_KEY,
                "source", source,
                "positions", slotBoardPositionMap(positions),
                "updatedAt", updatedAt
        );
    }

    private static Map<String, Object> positionMap(Map<String, GraphPosition> positions) {
        Map<String, Object> result = new LinkedHashMap<>();
        positions.forEach((category, position) -> result.put(category, position.toMap()));
        return result;
    }

    private static Map<String, Object> slotBoardPositionMap(Map<String, SlotBoardPosition> positions) {
        Map<String, Object> result = new LinkedHashMap<>();
        positions.forEach((category, position) -> result.put(category, position.toMap()));
        return result;
    }

    private record SavedLayout(Map<String, GraphPosition> positions, Object updatedAt) {
    }

    private record SavedSlotBoardLayout(Map<String, SlotBoardPosition> positions, Object updatedAt) {
    }

    public record GraphPosition(int x, int y) {
        Map<String, Object> toMap() {
            return Map.of("x", x, "y", y);
        }
    }

    public record SlotBoardPosition(double x, double y, double width, double height) {
        Map<String, Object> toMap() {
            return MockData.map(
                    "x", x,
                    "y", y,
                    "width", width,
                    "height", height
            );
        }
    }
}
