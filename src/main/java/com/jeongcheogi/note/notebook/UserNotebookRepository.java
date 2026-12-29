package com.jeongcheogi.note.notebook;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

public interface UserNotebookRepository extends JpaRepository<UserNotebook, String> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select n from UserNotebook n where n.userId = :userId")
    Optional<UserNotebook> findByUserIdForUpdate(@Param("userId") String userId);
}
