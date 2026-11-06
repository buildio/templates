package io.build.examples;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import org.springframework.stereotype.Component;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** One JVM owns the store; never scale this demonstration across replicas. */
@Component
public class TaskStore {
    private final List<ObjectNode> tasks = new ArrayList<>();
    public TaskStore() {
        ObjectNode first = JsonNodeFactory.instance.objectNode().put("title", "Run the Java example");
        first.putArray("tags").add("java");
        create(first);
        create(JsonNodeFactory.instance.objectNode().put("title", "Inspect the task API").put("completed", true));
    }
    public synchronized List<ObjectNode> list() { return tasks.stream().map(ObjectNode::deepCopy).toList(); }
    public synchronized ObjectNode create(ObjectNode value) {
        String now = Instant.now().toString();
        ObjectNode task = JsonNodeFactory.instance.objectNode().put("id", UUID.randomUUID().toString()).put("completed", false);
        task.putArray("tags"); task.putArray("checklist");
        task.put("createdAt", now).put("updatedAt", now).setAll(value.deepCopy());
        tasks.add(0, task);
        return task.deepCopy();
    }
    public synchronized ObjectNode update(String id, ObjectNode value) {
        for (ObjectNode task : tasks) if (task.path("id").asText().equals(id)) {
            task.setAll(value.deepCopy()); task.put("updatedAt", Instant.now().toString()); return task.deepCopy();
        }
        throw new TaskController.ApiError(404, "Task not found.");
    }
    public synchronized void delete(String id) {
        if (!tasks.removeIf(task -> task.path("id").asText().equals(id))) throw new TaskController.ApiError(404, "Task not found.");
    }
}
