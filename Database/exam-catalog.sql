CREATE TABLE original_question (
    id TEXT PRIMARY KEY,
    exam TEXT NOT NULL,
    subject INTEGER NOT NULL CHECK (subject BETWEEN 0 AND 4),
    number INTEGER NOT NULL CHECK (number BETWEEN 1 AND 100),
    content_json TEXT NOT NULL,
    UNIQUE (exam, number)
) STRICT;

CREATE TABLE exam_round (
    year INTEGER NOT NULL CHECK (year >= 2020),
    round INTEGER NOT NULL CHECK (round BETWEEN 1 AND 4),
    title TEXT NOT NULL,
    exam_date TEXT NOT NULL,
    cbt_ref INTEGER UNIQUE CHECK (cbt_ref > 0),
    PRIMARY KEY (year, round)
) STRICT;

CREATE TABLE cbt_question (
    exam_ref INTEGER NOT NULL REFERENCES exam_round(cbt_ref),
    number INTEGER NOT NULL CHECK (number BETWEEN 1 AND 100),
    stem TEXT NOT NULL,
    choice1 TEXT NOT NULL,
    choice2 TEXT NOT NULL,
    choice3 TEXT NOT NULL,
    choice4 TEXT NOT NULL,
    answer INTEGER NOT NULL CHECK (answer BETWEEN 1 AND 4),
    source_title TEXT NOT NULL,
    source_url TEXT NOT NULL,
    license_url TEXT NOT NULL,
    PRIMARY KEY (exam_ref, number)
) STRICT;

INSERT INTO exam_round (year, round, title, exam_date, cbt_ref) VALUES
    (2026, 3, '2026년 3회', '08.07', NULL),
    (2026, 2, '2026년 2회', '05.09', NULL),
    (2026, 1, '2026년 1회', '01.30', NULL),
    (2025, 3, '2025년 3회', '08.09', NULL),
    (2025, 2, '2025년 2회', '05.10', NULL),
    (2025, 1, '2025년 1회', '02.07', NULL),
    (2024, 3, '2024년 3회', '07.05', NULL),
    (2024, 2, '2024년 2회', '05.09', NULL),
    (2024, 1, '2024년 1회', '02.15', NULL),
    (2023, 3, '2023년 3회', '07.08', NULL),
    (2023, 2, '2023년 2회', '05.13', NULL),
    (2023, 1, '2023년 1회', '02.13', NULL),
    (2022, 3, '2022년 3회', '07.02', NULL),
    (2022, 2, '2022년 2회', '04.24', 15502),
    (2022, 1, '2022년 1회', '03.05', 15337),
    (2021, 3, '2021년 3회', '08.14', 15039),
    (2021, 2, '2021년 2회', '05.15', 14400),
    (2021, 1, '2021년 1회', '03.07', 14107),
    (2020, 4, '2020년 4회', '09.26', 13370),
    (2020, 3, '2020년 3회', '08.22', 13178),
    (2020, 1, '2020년 1·2회 통합', '06.06', 12564);
