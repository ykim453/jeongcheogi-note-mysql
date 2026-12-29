package com.jeongcheogi.note.visit;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;

import java.time.LocalDate;

@Entity
@Table(name = "study_visits")
@IdClass(StudyVisitId.class)
public class StudyVisit {
    @Id
    @Column(name = "site", length = 16, nullable = false)
    private String site;

    @Id
    @Column(name = "visit_day", nullable = false)
    private LocalDate visitDay;

    @Id
    @Column(name = "visitor_id", length = 36, nullable = false)
    private String visitorId;

    protected StudyVisit() {}

    public StudyVisit(String site, LocalDate visitDay, String visitorId) {
        this.site = site;
        this.visitDay = visitDay;
        this.visitorId = visitorId;
    }

    public String getSite() { return site; }
    public LocalDate getVisitDay() { return visitDay; }
    public String getVisitorId() { return visitorId; }
}
