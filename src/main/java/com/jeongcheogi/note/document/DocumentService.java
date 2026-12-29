package com.jeongcheogi.note.document;

import com.jeongcheogi.note.config.AppProperties;
import com.jeongcheogi.note.error.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
public class DocumentService {
    public static final long MAX_BYTES = 8_000_000L;
    private static final Set<String> ALLOWED_MIMES = Set.of(
        "application/pdf", "image/png", "image/jpeg", "image/webp"
    );
    private static final Pattern SAFE_KEY = Pattern.compile("^[a-zA-Z0-9._-]{1,120}$");

    private final StudyDocumentRepository documents;
    private final Path rootDir;

    public DocumentService(StudyDocumentRepository documents, AppProperties props) {
        this.documents = documents;
        this.rootDir = Path.of(props.getDocuments().getDir()).toAbsolutePath().normalize();
    }

    public record DocumentMeta(String id, String clientKey, String name, String contentType, long byteSize, Instant updatedAt) {}
    public record LoadedDocument(StudyDocument meta, byte[] bytes) {}

    @Transactional
    public DocumentMeta upload(String userId, MultipartFile file, String clientKey) {
        if (file == null || file.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "파일을 선택해 주세요.", "empty_file");
        }
        if (file.getSize() > MAX_BYTES) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "8MB 이하의 파일을 선택해 주세요.", "file_too_large");
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "파일을 읽지 못했어요.", "file_read_error");
        }
        if (bytes.length == 0 || bytes.length > MAX_BYTES) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "8MB 이하의 파일을 선택해 주세요.", "file_too_large");
        }

        String contentType = resolveMimeType(file.getContentType(), file.getOriginalFilename());
        if (!ALLOWED_MIMES.contains(contentType) || !validMagicBytes(bytes, contentType)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "8MB 이하의 PDF, PNG, JPG, WEBP 파일을 선택해 주세요.", "invalid_document");
        }

        String normalizedKey = null;
        if (clientKey != null && !clientKey.isBlank()) {
            normalizedKey = clientKey.trim();
            if (!SAFE_KEY.matcher(normalizedKey).matches()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "문서 식별자 형식이 올바르지 않아요.", "invalid_document_id");
            }
        }

        String fileName = sanitizeFileName(file.getOriginalFilename(), contentType);
        Instant now = Instant.now();

        Optional<StudyDocument> existing = normalizedKey != null
            ? documents.findByUserIdAndClientKey(userId, normalizedKey)
            : Optional.empty();

        StudyDocument entity;
        if (existing.isPresent()) {
            entity = existing.get();
            entity.setFileName(fileName);
            entity.setContentType(contentType);
            entity.setByteSize(bytes.length);
            entity.setUpdatedAt(now);
        } else {
            String id = UUID.randomUUID().toString();
            String relativePath = userId + "/" + id + ".bin";
            entity = new StudyDocument(id, userId, normalizedKey, fileName, contentType, bytes.length, relativePath, now);
        }

        writeBytes(entity.getStoragePath(), bytes);
        documents.save(entity);
        return toMeta(entity);
    }

    @Transactional(readOnly = true)
    public LoadedDocument download(String userId, String idOrKey) {
        StudyDocument entity = resolveOwnedDocument(userId, idOrKey);
        Path target = resolveSafePath(entity.getStoragePath());
        if (!Files.exists(target)) {
            throw new ApiException(HttpStatus.NOT_FOUND, "원본 파일을 찾을 수 없어요.", "document_not_found");
        }
        try {
            return new LoadedDocument(entity, Files.readAllBytes(target));
        } catch (IOException ex) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "원본 파일을 불러오지 못했어요.", "document_read_failed");
        }
    }

    @Transactional
    public void delete(String userId, String idOrKey) {
        StudyDocument entity = resolveOwnedDocument(userId, idOrKey);
        Path target = resolveSafePath(entity.getStoragePath());
        documents.delete(entity);
        try {
            Files.deleteIfExists(target);
        } catch (IOException ignored) {
            // Best effort file cleanup after metadata removal
        }
    }

    private StudyDocument resolveOwnedDocument(String userId, String idOrKey) {
        if (idOrKey == null || idOrKey.isBlank() || !SAFE_KEY.matcher(idOrKey).matches()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "문서 식별자가 올바르지 않아요.", "invalid_document_id");
        }
        Optional<StudyDocument> byClientKey = documents.findByUserIdAndClientKey(userId, idOrKey);
        if (byClientKey.isPresent()) {
            return byClientKey.get();
        }
        StudyDocument byId = documents.findById(idOrKey)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "원본 파일을 찾을 수 없어요.", "document_not_found"));
        if (!byId.getUserId().equals(userId)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "본인이 저장한 원본 파일만 접근할 수 있어요.", "forbidden");
        }
        return byId;
    }

    private void writeBytes(String relativePath, byte[] bytes) {
        Path target = resolveSafePath(relativePath);
        try {
            Files.createDirectories(target.getParent());
            Path tmp = target.resolveSibling(target.getFileName() + ".tmp");
            Files.write(tmp, bytes);
            Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException ex) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "원본 파일을 저장하지 못했어요.", "document_write_failed");
        }
    }

    private Path resolveSafePath(String relativePath) {
        Path resolved = rootDir.resolve(relativePath).normalize();
        if (!resolved.startsWith(rootDir)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "잘못된 파일 경로예요.", "invalid_path");
        }
        return resolved;
    }

    public static boolean validMagicBytes(byte[] bytes, String mime) {
        if (bytes == null) return false;
        return switch (mime) {
            case "application/pdf" -> bytes.length >= 5
                && bytes[0] == '%' && bytes[1] == 'P' && bytes[2] == 'D' && bytes[3] == 'F' && bytes[4] == '-';
            case "image/png" -> bytes.length >= 8
                && (bytes[0] & 0xFF) == 137 && bytes[1] == 80 && bytes[2] == 78 && bytes[3] == 71
                && bytes[4] == 13 && bytes[5] == 10 && bytes[6] == 26 && bytes[7] == 10;
            case "image/jpeg" -> bytes.length >= 3
                && (bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xD8 && (bytes[2] & 0xFF) == 0xFF;
            case "image/webp" -> bytes.length >= 12
                && bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P';
            default -> false;
        };
    }

    private static String resolveMimeType(String declared, String filename) {
        if (declared != null) {
            String normalized = declared.split(";")[0].trim().toLowerCase();
            if ("image/jpg".equals(normalized)) return "image/jpeg";
            if (ALLOWED_MIMES.contains(normalized)) return normalized;
        }
        if (filename != null) {
            String lower = filename.toLowerCase();
            if (lower.endsWith(".pdf")) return "application/pdf";
            if (lower.endsWith(".png")) return "image/png";
            if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
            if (lower.endsWith(".webp")) return "image/webp";
        }
        return "";
    }

    private static String sanitizeFileName(String raw, String mime) {
        if (raw == null || raw.isBlank()) {
            return switch (mime) {
                case "application/pdf" -> "document.pdf";
                case "image/png" -> "image.png";
                case "image/jpeg" -> "image.jpg";
                case "image/webp" -> "image.webp";
                default -> "attachment";
            };
        }
        String base = raw.replace('\\', '/');
        int slash = base.lastIndexOf('/');
        if (slash >= 0) base = base.substring(slash + 1);
        base = base.replaceAll("[\\r\\n\\t\"]", "").trim();
        if (base.isEmpty()) return "attachment";
        return base.length() > 200 ? base.substring(0, 200) : base;
    }

    private static DocumentMeta toMeta(StudyDocument entity) {
        return new DocumentMeta(entity.getId(), entity.getClientKey(), entity.getFileName(),
            entity.getContentType(), entity.getByteSize(), entity.getUpdatedAt());
    }
}
