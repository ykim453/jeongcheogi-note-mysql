package com.jeongcheogi.note.notebook;

import tools.jackson.databind.JsonNode;

import java.time.Instant;

public final class NotebookDtos {
    private NotebookDtos() {}

    public record SaveRequest(Long expectedRevision, JsonNode payload) {}

    public record NotebookResponse(
        boolean saved,
        JsonNode payload,
        long revision,
        String generation,
        Instant updatedAt
    ) {}
}
