package com.jeongcheogi.note.document;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

import java.time.Instant;

@Entity
@Table(name = "study_documents", indexes = {
    @Index(name = "idx_study_doc_user_client", columnList = "user_id, client_key")
})
public class StudyDocument {
    @Id
    @Column(length = 64, nullable = false)
    private String id;

    @Column(name = "user_id", length = 36, nullable = false)
    private String userId;

    @Column(name = "client_key", length = 128)
    private String clientKey;

    @Column(name = "file_name", length = 255, nullable = false)
    private String fileName;

    @Column(name = "content_type", length = 64, nullable = false)
    private String contentType;

    @Column(name = "byte_size", nullable = false)
    private long byteSize;

    @Column(name = "storage_path", length = 255, nullable = false)
    private String storagePath;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected StudyDocument() {}

    public StudyDocument(String id, String userId, String clientKey, String fileName,
                         String contentType, long byteSize, String storagePath, Instant updatedAt) {
        this.id = id;
        this.userId = userId;
        this.clientKey = clientKey;
        this.fileName = fileName;
        this.contentType = contentType;
        this.byteSize = byteSize;
        this.storagePath = storagePath;
        this.updatedAt = updatedAt;
    }

    public String getId() { return id; }
    public String getUserId() { return userId; }
    public String getClientKey() { return clientKey; }
    public String getFileName() { return fileName; }
    public void setFileName(String fileName) { this.fileName = fileName; }
    public String getContentType() { return contentType; }
    public void setContentType(String contentType) { this.contentType = contentType; }
    public long getByteSize() { return byteSize; }
    public void setByteSize(long byteSize) { this.byteSize = byteSize; }
    public String getStoragePath() { return storagePath; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
