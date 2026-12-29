package com.jeongcheogi.note.document;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface StudyDocumentRepository extends JpaRepository<StudyDocument, String> {
    Optional<StudyDocument> findByUserIdAndClientKey(String userId, String clientKey);
}
