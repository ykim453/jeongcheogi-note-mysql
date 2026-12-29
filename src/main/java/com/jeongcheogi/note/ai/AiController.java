package com.jeongcheogi.note.ai;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

import java.util.Map;

@RestController
@RequestMapping("/api")
public class AiController {
    private final AiService aiService;

    public AiController(AiService aiService) {
        this.aiService = aiService;
    }

    @GetMapping("/tutor")
    public ResponseEntity<AiService.TutorStatus> tutorStatus() {
        return ResponseEntity.ok(aiService.status());
    }

    @PostMapping("/tutor")
    public ResponseEntity<Map<String, String>> tutor(@RequestBody JsonNode body) {
        return ResponseEntity.ok(aiService.tutor(body));
    }

    @PostMapping("/import")
    public ResponseEntity<ObjectNode> extract(@RequestBody JsonNode body) {
        return ResponseEntity.ok(aiService.extract(body));
    }
}
