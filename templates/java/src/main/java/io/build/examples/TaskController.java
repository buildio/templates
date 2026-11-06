package io.build.examples;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.io.IOException;
import java.net.URI;
import java.util.*;

@RestController
public class TaskController {
    static final int MAX_BODY_BYTES = 65536;
    private final TaskStore store;
    private final ObjectMapper json;
    public TaskController(TaskStore store, ObjectMapper json) { this.store = store; this.json = json; }
    @GetMapping("/healthz") public Map<String, String> health() { return Map.of("status", "ok", "example", "java", "mode", "server-memory"); }
    @GetMapping("/readyz") public Map<String, String> ready() { return Map.of("status", "ready", "example", "java", "mode", "server-memory"); }
    @GetMapping(value="/", produces="text/html") public ClassPathResource index() { return asset("index.html"); }
    @GetMapping(value="/app.js", produces="text/javascript") public ClassPathResource script() { return asset("app.js"); }
    @GetMapping(value="/style.css", produces="text/css") public ClassPathResource style() { return asset("style.css"); }
    private ClassPathResource asset(String name) { return new ClassPathResource("static/" + name); }
    @GetMapping("/api/tasks") public Map<String, ?> list() { return Map.of("tasks", store.list()); }
    @PostMapping("/api/tasks") public ResponseEntity<?> create(HttpServletRequest request) throws IOException {
        assertOrigin(request); return ResponseEntity.status(201).body(Map.of("task", store.create(input(request, true))));
    }
    @PatchMapping("/api/tasks/{id}") public Map<String, ?> update(@PathVariable String id, HttpServletRequest request) throws IOException {
        assertOrigin(request); validId(id); return Map.of("task", store.update(id, input(request, false)));
    }
    @DeleteMapping("/api/tasks/{id}") public ResponseEntity<Void> delete(@PathVariable String id, HttpServletRequest request) {
        assertOrigin(request); validId(id); store.delete(id); return ResponseEntity.noContent().build();
    }
    private void validId(String id) {
        if (!id.matches("(?i)[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}")) throw new ApiError(400, "Invalid task ID.");
    }
    private ObjectNode input(HttpServletRequest request, boolean create) throws IOException {
        String type = Optional.ofNullable(request.getContentType()).orElse("").split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
        if (!(type.equals("application/json") || type.startsWith("application/") && type.endsWith("+json"))) throw new ApiError(415, "Send an application/json request body.");
        byte[] raw = request.getInputStream().readNBytes(MAX_BODY_BYTES + 1);
        if (raw.length > MAX_BODY_BYTES) throw new ApiError(413, "Request body exceeds 64 KiB.");
        JsonNode value;
        try {
            String decoded = java.nio.charset.StandardCharsets.UTF_8.newDecoder().decode(java.nio.ByteBuffer.wrap(raw)).toString();
            value = json.reader().with(com.fasterxml.jackson.databind.DeserializationFeature.FAIL_ON_TRAILING_TOKENS).readTree(decoded);
        } catch (IOException | RuntimeException error) { throw new ApiError(400, "The body must contain valid UTF-8 JSON."); }
        if (value == null || !value.isObject() || value.isEmpty()) throw new ApiError(400, "Expected a nonempty JSON object.");
        Set<String> allowed = Set.of("title", "completed", "tags", "checklist");
        value.fieldNames().forEachRemaining(key -> { if (!allowed.contains(key)) throw new ApiError(400, "Unknown task field."); });
        if (create && !value.has("title")) throw new ApiError(400, "Title is required.");
        ObjectNode result = json.createObjectNode();
        if (value.has("title")) result.put("title", text(value.get("title"), "Title", 160));
        if (value.has("completed")) {
            if (!value.get("completed").isBoolean()) throw new ApiError(400, "Completed must be a boolean.");
            result.put("completed", value.get("completed").booleanValue());
        }
        if (value.has("tags")) {
            JsonNode tags = value.get("tags");
            if (!tags.isArray() || tags.size() > 10) throw new ApiError(400, "Provide at most 10 tags.");
            Set<String> unique = new LinkedHashSet<>();
            tags.forEach(tag -> unique.add(text(tag, "Tag", 32)));
            var target = result.putArray("tags"); unique.forEach(target::add);
        }
        if (value.has("checklist")) {
            JsonNode items = value.get("checklist");
            if (!items.isArray() || items.size() > 20) throw new ApiError(400, "Provide at most 20 checklist items.");
            Set<String> ids = new HashSet<>(); var target = result.putArray("checklist");
            for (JsonNode item : items) {
                if (!item.isObject() || item.size() != 3 || !item.has("completed") || !item.get("completed").isBoolean()) throw new ApiError(400, "Invalid checklist item.");
                String id = text(item.get("id"), "Checklist ID", 80);
                if (!ids.add(id)) throw new ApiError(400, "Checklist IDs must be unique.");
                target.addObject().put("id", id).put("text", text(item.get("text"), "Checklist text", 160)).put("completed", item.get("completed").booleanValue());
            }
        }
        return result;
    }
    private String text(JsonNode value, String label, int limit) {
        if (value == null || !value.isTextual()) throw new ApiError(400, label + " must be text.");
        String str = value.textValue().strip();
        if (str.isEmpty() || str.codePointCount(0, str.length()) > limit) throw new ApiError(400, label + " must contain 1–" + limit + " characters.");
        for (int i = 0; i < str.length(); i++) {
            char c = str.charAt(i);
            if (Character.isHighSurrogate(c)) {
                if (++i >= str.length() || !Character.isLowSurrogate(str.charAt(i))) throw new ApiError(400, "Invalid Unicode text.");
            } else if (Character.isLowSurrogate(c)) throw new ApiError(400, "Invalid Unicode text.");
        }
        return str;
    }
    private String origin(String value) {
        URI uri = URI.create(value);
        String scheme = uri.getScheme();
        if (!("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) || uri.getHost() == null || uri.getUserInfo() != null || uri.getRawQuery() != null || uri.getRawFragment() != null || !(uri.getPath().isEmpty() || uri.getPath().equals("/"))) throw new IllegalArgumentException();
        int port = uri.getPort();
        if (port == (scheme.equalsIgnoreCase("https") ? 443 : 80)) port = -1;
        return scheme.toLowerCase(Locale.ROOT) + "://" + uri.getHost().toLowerCase(Locale.ROOT) + (port == -1 ? "" : ":" + port);
    }
    private void assertOrigin(HttpServletRequest request) {
        if ("cross-site".equals(request.getHeader("Sec-Fetch-Site"))) throw new ApiError(403, "Cross-origin writes are not allowed.");
        String received = request.getHeader("Origin"); if (received == null) return;
        String configured = System.getenv("PUBLIC_ORIGIN");
        String expected;
        try { expected = origin(configured == null ? request.getScheme() + "://" + request.getHeader("Host") : configured); }
        catch (IllegalArgumentException error) { throw new ApiError(503, "Check the PUBLIC_ORIGIN server configuration."); }
        try { if (!expected.equals(origin(received))) throw new IllegalArgumentException(); }
        catch (IllegalArgumentException error) { throw new ApiError(403, "Cross-origin writes are not allowed."); }
    }
    public static class ApiError extends RuntimeException {
        final int status;
        ApiError(int status, String message) { super(message); this.status = status; }
    }
    @RestControllerAdvice
    public static class Errors {
        @ExceptionHandler(ApiError.class) ResponseEntity<?> api(ApiError error) { return ResponseEntity.status(error.status).body(Map.of("error", error.getMessage())); }
    }
}
