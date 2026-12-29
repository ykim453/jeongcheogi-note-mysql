package com.jeongcheogi.note.visit;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;

public interface StudyVisitRepository extends JpaRepository<StudyVisit, StudyVisitId> {
    @Modifying
    @Query("delete from StudyVisit v where v.visitDay < :cutoff")
    void deleteOlderThan(@Param("cutoff") LocalDate cutoff);

    @Query("select v from StudyVisit v where v.visitDay >= :start and v.visitDay <= :end")
    List<StudyVisit> findBetween(@Param("start") LocalDate start, @Param("end") LocalDate end);
}
