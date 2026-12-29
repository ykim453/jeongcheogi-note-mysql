package com.jeongcheogi.note.visit;

import java.io.Serializable;
import java.time.LocalDate;
import java.util.Objects;

public class StudyVisitId implements Serializable {
    private String site;
    private LocalDate visitDay;
    private String visitorId;

    public StudyVisitId() {}

    public StudyVisitId(String site, LocalDate visitDay, String visitorId) {
        this.site = site;
        this.visitDay = visitDay;
        this.visitorId = visitorId;
    }

    public String getSite() { return site; }
    public LocalDate getVisitDay() { return visitDay; }
    public String getVisitorId() { return visitorId; }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof StudyVisitId that)) return false;
        return Objects.equals(site, that.site)
            && Objects.equals(visitDay, that.visitDay)
            && Objects.equals(visitorId, that.visitorId);
    }

    @Override
    public int hashCode() {
        return Objects.hash(site, visitDay, visitorId);
    }
}
