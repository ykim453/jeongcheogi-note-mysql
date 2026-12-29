package com.jeongcheogi.note.notebook;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "notebooks")
public class UserNotebook {
    public static final String EMPTY_PAYLOAD = "{\"bank\":{},\"records\":{},\"studyHistory\":{}}";

    @Id
    @Column(name = "user_id", length = 36, nullable = false)
    private String userId;

    @Lob
    @Column(name = "payload", nullable = false, columnDefinition = "LONGTEXT")
    private String payload;

    @Column(name = "revision", nullable = false)
    private long revision;

    @Column(name = "generation", length = 36, nullable = false)
    private String generation;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected UserNotebook() {}

    public UserNotebook(String userId, String payload, long revision, String generation, Instant updatedAt) {
        this.userId = userId;
        this.payload = payload;
        this.revision = revision;
        this.generation = generation;
        this.updatedAt = updatedAt;
    }

    public static UserNotebook createEmpty(String userId, Instant now) {
        return new UserNotebook(userId, EMPTY_PAYLOAD, 0L, UUID.randomUUID().toString(), now);
    }

    public String getUserId() { return userId; }
    public String getPayload() { return payload; }
    public void setPayload(String payload) { this.payload = payload; }
    public long getRevision() { return revision; }
    public void setRevision(long revision) { this.revision = revision; }
    public String getGeneration() { return generation; }
    public void setGeneration(String generation) { this.generation = generation; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
