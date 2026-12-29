package com.jeongcheogi.note.visit;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.LocalDate;

@Entity
@Table(name = "visit_settings")
public class VisitSetting {
    @Id
    private Integer id;

    @Column(name = "read_code", length = 64, nullable = false)
    private String readCode;

    @Column(name = "last_purge")
    private LocalDate lastPurge;

    protected VisitSetting() {}

    public VisitSetting(Integer id, String readCode, LocalDate lastPurge) {
        this.id = id;
        this.readCode = readCode;
        this.lastPurge = lastPurge;
    }

    public Integer getId() { return id; }
    public String getReadCode() { return readCode; }
    public void setReadCode(String readCode) { this.readCode = readCode; }
    public LocalDate getLastPurge() { return lastPurge; }
    public void setLastPurge(LocalDate lastPurge) { this.lastPurge = lastPurge; }
}
