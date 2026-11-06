package io.build.examples;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class TaskApiTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    private JsonNode body(MockHttpServletRequestBuilder request, int status) throws Exception {
        return json.readTree(mvc.perform(request).andExpect(status().is(status)).andReturn().getResponse().getContentAsString());
    }
    @Test void healthAssetsAndMissingRoutes() throws Exception {
        for (String route : new String[]{"/healthz", "/readyz", "/", "/app.js", "/style.css"}) {
            mvc.perform(get(route)).andExpect(status().isOk()).andExpect(header().string("X-Content-Type-Options", "nosniff"));
            mvc.perform(head(route)).andExpect(status().isOk());
        }
        mvc.perform(get("/unknown")).andExpect(status().isNotFound());
        mvc.perform(get("/pom.xml")).andExpect(status().isNotFound());
        mvc.perform(get("/assets/missing.js")).andExpect(status().isNotFound());
    }
    @Test void completeCrudRetainsMetadataAndDefensiveCopies() throws Exception {
        JsonNode task = body(post("/api/tasks").contentType("application/json").content("{\"title\":\"  Created in test  \",\"tags\":[\" x \",\"x\"],\"checklist\":[{\"id\":\"a\",\"text\":\" Check it \",\"completed\":false}]}"),201).get("task");
        String path = "/api/tasks/" + task.get("id").asText();
        try {
            assertEquals("Created in test", task.get("title").asText());
            assertEquals(1, task.get("tags").size());
            assertEquals("Check it", task.get("checklist").get(0).get("text").asText());
            JsonNode updated = body(patch(path).contentType("application/json").content("{\"title\":\"Edited\",\"completed\":true}"),200).get("task");
            assertTrue(updated.get("completed").asBoolean());
            assertEquals(task.get("createdAt"), updated.get("createdAt"));
            assertEquals(task.get("checklist"), updated.get("checklist"));
            assertTrue(body(get("/api/tasks"),200).get("tasks").toString().contains("Edited"));
        } finally { mvc.perform(delete(path)).andExpect(status().isNoContent()).andExpect(content().string("")); }
        mvc.perform(delete(path)).andExpect(status().isNotFound());
        TaskStore first = new TaskStore();
        var copy = first.list(); copy.get(0).put("title", "mutated copy");
        assertNotEquals("mutated copy", first.list().get(0).get("title").asText());
        assertEquals(2, new TaskStore().list().size());
    }
    @Test void rejectsInvalidPayloadsWithoutMutation() throws Exception {
        int count = body(get("/api/tasks"),200).get("tasks").size();
        String[] invalid = {"null", "[]", "{}", "{", "{\"title\":\" \"}", "{\"title\":\"x\",\"completed\":1}", "{\"title\":\"x\",\"unknown\":true}", "{\"title\":\"x\",\"tags\":[\"\"]}", "{\"title\":\"x\",\"checklist\":[{\"id\":\"a\",\"text\":\"x\",\"completed\":1}]}", "{\"title\":\"\\ud800\"}", "{\"title\":NaN}", "{\"title\":\"x\"} {}"};
        for (String value : invalid) mvc.perform(post("/api/tasks").contentType("application/json").content(value)).andExpect(status().isBadRequest());
        mvc.perform(post("/api/tasks").contentType("application/json").content(new byte[]{(byte)0xff})).andExpect(status().isBadRequest());
        mvc.perform(post("/api/tasks").contentType("application/json").content("{\"title\":\"" + "x".repeat(161) + "\"}")).andExpect(status().isBadRequest());
        mvc.perform(post("/api/tasks").contentType("application/json").content(" ".repeat(65537))).andExpect(status().isPayloadTooLarge());
        mvc.perform(post("/api/tasks").contentType("text/plain").content("{}")).andExpect(status().isUnsupportedMediaType());
        assertEquals(count, body(get("/api/tasks"),200).get("tasks").size());
    }
    @Test void writesEnforceOriginAndIds() throws Exception {
        for (String method : new String[]{"POST", "PATCH", "DELETE"}) {
            String route = method.equals("POST") ? "/api/tasks" : "/api/tasks/76135c37-6071-4a23-a467-62efa9acd201";
            mvc.perform(request(org.springframework.http.HttpMethod.valueOf(method),route).header("Origin","https://elsewhere.example").contentType("application/json").content("{\"title\":\"blocked\"}")).andExpect(status().isForbidden());
        }
        mvc.perform(post("/api/tasks").header("Sec-Fetch-Site", "cross-site").contentType("application/json").content("{\"title\":\"blocked\"}")).andExpect(status().isForbidden());
        mvc.perform(delete("/api/tasks/not-a-uuid")).andExpect(status().isBadRequest());
        JsonNode task = body(post("/api/tasks").header("Host","localhost").header("Origin","http://localhost").contentType("application/vnd.example+json").content("{\"title\":\"same origin\"}"),201).get("task");
        mvc.perform(delete("/api/tasks/" + task.get("id").asText())).andExpect(status().isNoContent());
    }
}
