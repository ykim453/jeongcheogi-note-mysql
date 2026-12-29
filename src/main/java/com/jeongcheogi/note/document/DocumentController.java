package com.jeongcheogi.note.document;

import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;

@RestController
@RequestMapping("/api/documents")
public class DocumentController {
    private final DocumentService documentService;

    public DocumentController(DocumentService documentService) {
        this.documentService = documentService;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<DocumentService.DocumentMeta> upload(Authentication auth,
                                                               @RequestParam("file") MultipartFile file,
                                                               @RequestParam(value = "id", required = false) String clientKey) {
        DocumentService.DocumentMeta meta = documentService.upload((String) auth.getPrincipal(), file, clientKey);
        return ResponseEntity.status(HttpStatus.CREATED).body(meta);
    }

    @GetMapping("/{id}")
    public ResponseEntity<byte[]> download(Authentication auth, @PathVariable("id") String id) {
        DocumentService.LoadedDocument loaded = documentService.download((String) auth.getPrincipal(), id);
        ContentDisposition disposition = ContentDisposition.inline()
            .filename(loaded.meta().getFileName(), StandardCharsets.UTF_8)
            .build();
        return ResponseEntity.ok()
            .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
            .header("X-Document-Name", loaded.meta().getFileName())
            .contentType(MediaType.parseMediaType(loaded.meta().getContentType()))
            .contentLength(loaded.bytes().length)
            .body(loaded.bytes());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(Authentication auth, @PathVariable("id") String id) {
        documentService.delete((String) auth.getPrincipal(), id);
        return ResponseEntity.noContent().build();
    }
}
