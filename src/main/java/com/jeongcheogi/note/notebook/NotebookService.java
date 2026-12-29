package com.jeongcheogi.note.notebook;

import com.jeongcheogi.note.error.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.UUID;

@Service
public class NotebookService {
    public static final int MAX_PAYLOAD_BYTES = 5_242_880;

    private final UserNotebookRepository notebooks;
    private final ObjectMapper objectMapper;

    public NotebookService(UserNotebookRepository notebooks, ObjectMapper objectMapper) {
        this.notebooks = notebooks;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public NotebookDtos.NotebookResponse getNotebook(String userId) {
        UserNotebook row = notebooks.findById(userId)
            .orElseGet(() -> notebooks.save(UserNotebook.createEmpty(userId, Instant.now())));
        return toResponse(true, row);
    }

    @Transactional
    public NotebookDtos.NotebookResponse saveNotebook(String userId, NotebookDtos.SaveRequest request) {
        if (request == null || request.expectedRevision() == null || request.expectedRevision() < 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "리비전 정보를 확인해 주세요.", "invalid_revision");
        }
        String serialized = validateAndSerialize(request.payload());

        UserNotebook row = notebooks.findByUserIdForUpdate(userId)
            .orElseGet(() -> notebooks.saveAndFlush(UserNotebook.createEmpty(userId, Instant.now())));

        if (row.getRevision() != request.expectedRevision()) {
            return toResponse(false, row);
        }

        row.setPayload(serialized);
        row.setRevision(row.getRevision() + 1);
        row.setUpdatedAt(Instant.now());
        notebooks.saveAndFlush(row);
        return toResponse(true, row);
    }

    @Transactional
    public NotebookDtos.NotebookResponse resetNotebook(String userId) {
        UserNotebook row = notebooks.findByUserIdForUpdate(userId)
            .orElseGet(() -> notebooks.saveAndFlush(UserNotebook.createEmpty(userId, Instant.now())));

        row.setPayload(UserNotebook.EMPTY_PAYLOAD);
        row.setRevision(row.getRevision() + 1);
        row.setGeneration(UUID.randomUUID().toString());
        row.setUpdatedAt(Instant.now());
        notebooks.saveAndFlush(row);
        return toResponse(true, row);
    }

    private String validateAndSerialize(JsonNode payload) {
        if (payload == null || !payload.isObject()
            || !payload.has("bank") || !payload.get("bank").isObject()
            || !payload.has("records") || !payload.get("records").isObject()
            || !payload.has("studyHistory") || !payload.get("studyHistory").isObject()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "학습 기록 형식이 올바르지 않아요.", "invalid_notebook");
        }
        String json = objectMapper.writeValueAsString(payload);
        if (json.getBytes(StandardCharsets.UTF_8).length > MAX_PAYLOAD_BYTES) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "학습 기록 저장 용량(5MB)을 초과했어요.", "notebook_too_large");
        }
        return json;
    }

    private NotebookDtos.NotebookResponse toResponse(boolean saved, UserNotebook row) {
        JsonNode parsed = objectMapper.readTree(row.getPayload());
        return new NotebookDtos.NotebookResponse(saved, parsed, row.getRevision(), row.getGeneration(), row.getUpdatedAt());
    }
}
