"""Run with Python 3; optional --java-home points at an installed JDK.

Writes no deliverables outside this directory. Temporary Java validation files
are removed by TemporaryDirectory after the check.
"""
import argparse
import contextlib
import io
import ipaddress
import itertools
import json
import pathlib
import re
import shutil
import sqlite3
import subprocess
import tempfile
from collections import Counter, deque

import database_programming as generator


def render_rows(rows):
    return "; ".join("(" + ", ".join(str(x) if x is not None else "NULL" for x in row) + ")"
                     for row in rows) if rows else "결과 행 없음"


def run_python(code):
    output = io.StringIO()
    with contextlib.redirect_stdout(output):
        exec(compile(code, "<validation>", "exec"), {})
    return output.getvalue().strip()


def expected_audit_value(audit):
    kind = audit["kind"]
    if kind == "sql":
        with sqlite3.connect(":memory:") as connection:
            connection.executescript(audit["setup"])
            connection.executescript(audit["before"])
            return connection.execute(audit["query"]).fetchall()
    if kind == "python":
        return run_python(audit["code"])
    if kind == "c_int":
        a,b = audit["values"]
        quotient,remainder = divmod(a,b)
        return quotient+remainder
    if kind == "c_pointer":
        values,start,offset,increment = audit["values"]
        assert 0 <= start+offset < len(values)
        updated = list(values)
        updated[start+offset] += increment
        return updated[start+offset]
    if kind == "c_bit":
        x,y,shift = audit["values"]
        # Independently reconstruct AND from matching binary set positions.
        and_value = sum(2**bit for bit in range(16) if (x//2**bit)%2 and (y//2**bit)%2)
        shifted = and_value * 2**shift
        assert shifted < 65536
        return shifted if shifted%2 else shifted+1
    if kind == "c_static":
        value,increment,calls = audit["values"]
        returned = []
        for _ in range(calls):
            value += increment
            returned.append(value)
        return sum(returned)
    if kind == "java_loop":
        values,divisor = audit["values"]
        return sum(values) - sum(x for x in values if x%divisor == 0)
    if kind == "java_dispatch":
        parent,child,multiplier = audit["values"]
        return parent+sum(child for _ in range(multiplier))
    if kind in ("stack", "queue"):
        data = []
        for action,value in audit["operations"]:
            if action in ("push","enqueue"):
                data.append(value)
            elif action=="pop":
                data=data[:-1]
            else:
                data=data[1:]
        first,second = (data[-1],data[-2]) if kind=="stack" else data[:2]
        return f"{first}, {second}"
    if kind == "rr":
        # One-unit clock simulation, independent from the generator's slices.
        queue = deque(range(3))
        consumed = [0,0,0]
        completed = {}
        now = 0
        while queue:
            job=queue.popleft()
            for _ in range(audit["quantum"]):
                consumed[job]+=1
                now+=1
                if consumed[job]==audit["bursts"][job]:
                    completed[job]=now
                    break
            if job not in completed:
                queue.append(job)
        return completed[audit["target"]]
    if kind == "sjf":
        arrivals,bursts=audit["arrivals"],audit["bursts"]
        # Enumerate all complete schedules and select the one obeying SJF.
        valid=[]
        for ordering in itertools.permutations(range(4)):
            now=0
            remaining=set(range(4))
            waits={}
            for job in ordering:
                now=max(now,min(arrivals[i] for i in remaining))
                ready=[i for i in remaining if arrivals[i]<=now]
                selected=sorted(ready,key=lambda i:(bursts[i],arrivals[i],i))[0]
                if job!=selected:
                    break
                waits[job]=now-arrivals[job]
                now+=bursts[job]
                remaining.remove(job)
            else:
                valid.append(waits[audit["target"]])
        assert len(valid)==1
        return valid[0]
    if kind == "lru":
        resident=set()
        last_seen={}
        faults=0
        for time,page in enumerate(audit["references"]):
            if page not in resident:
                faults+=1
                if len(resident)==audit["capacity"]:
                    resident.remove(min(resident,key=lambda value:last_seen[value]))
                resident.add(page)
            last_seen[page]=time
        return faults
    if kind == "subnets":
        source,target=audit["prefixes"]
        network=ipaddress.ip_network(f"10.0.0.0/{source}")
        return sum(1 for _ in network.subnets(new_prefix=target))
    if kind == "tcp_ack":
        first_seq,first_len,gap_len,last_len=audit["values"]
        received=set(range(first_seq,first_seq+first_len))
        received.update(range(first_seq+first_len+gap_len,first_seq+first_len+gap_len+last_len))
        cursor=first_seq
        while cursor in received:
            cursor+=1
        return cursor
    raise AssertionError(kind)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--java-home")
    args=parser.parse_args()
    generator.AUDIT.clear()
    all_questions=[]
    round_questions=[]
    record_groups=[]
    expected_keys={"subject","number","topic","stem","options","answer","explanation"}
    for r in range(21):
        before=len(generator.AUDIT)
        questions=generator.generate(r)
        records=generator.AUDIT[before:]
        assert len(questions)==40
        assert Counter(q["subject"] for q in questions)=={2:20,3:20}
        for subject in (2,3):
            assert [q["number"] for q in questions if q["subject"]==subject]==list(range(1,21))
        for q in questions:
            assert set(q)==expected_keys
            assert len(q["options"])==len(set(q["options"]))==4
            assert all(isinstance(x,str) and x for x in q["options"])
            assert 1<=q["answer"]<=4
            assert len(q["explanation"])>=35
            assert q["explanation"].count(".")>=2
            assert not re.search(r"https?://",q["stem"])
        all_questions.extend(questions)
        round_questions.append(questions)
        record_groups.append(records)
    assert len(all_questions)==len({q["stem"] for q in all_questions})==840
    for subject in (2,3):
        for number in range(1,21):
            variants=[q for q in all_questions if q["subject"]==subject and q["number"]==number]
            assert len({q["stem"] for q in variants})==21

    for record in generator.AUDIT:
        assert expected_audit_value(record)==record["result"], record

    sql_numbers=[1,2,3,4,5,6,7,8,9,10,11,12,16,20]
    for questions,records in zip(round_questions,record_groups):
        sql_records=[record for record in records if record["kind"]=="sql"]
        assert len(sql_records)==len(sql_numbers)
        for number,record in zip(sql_numbers,sql_records):
            question=questions[number-1]
            actual=expected_audit_value(record)
            if number in (3,4,7,8,12):
                expected=render_rows(actual)
            elif number==5:
                expected=f"{actual[0][0]}, {actual[0][1]}, {int(actual[0][2])}"
            elif number==9:
                expected=str(len(actual))
            elif number==20:
                expected=f"{actual[0][0]}, {actual[0][1]}"
            else:
                expected=str(actual[0][0])
            assert question["options"][question["answer"]-1]==expected,(question,expected)
        for question in questions[20:27]:
            code=question["stem"].split("\n",1)[1]
            assert run_python(code)==question["options"][question["answer"]-1]
        remaining_records=[record for record in records if record["kind"] not in ("sql","python")]
        assert len(remaining_records)==13
        for question,record in zip(questions[27:],remaining_records):
            assert str(expected_audit_value(record))==question["options"][question["answer"]-1]

    java_count=0
    java_home=pathlib.Path(args.java_home) if args.java_home else None
    java=str(java_home/"bin"/"java.exe") if java_home else shutil.which("java")
    javac=str(java_home/"bin"/"javac.exe") if java_home else shutil.which("javac")
    if java and javac:
        classes=[]
        invocations=[]
        expected=[]
        for r,questions in enumerate(round_questions):
            for number in (12,13):
                question=questions[20+number-1]
                code=question["stem"].split("\n",1)[1]
                suffix=f"R{r}N{number}"
                code=re.sub(r"\bMain\b","Check"+suffix,code)
                code=re.sub(r"\bParent\b","Parent"+suffix,code)
                code=re.sub(r"\bChild\b","Child"+suffix,code)
                code=code.replace("public class Check","class Check")
                classes.append(code)
                invocations.append(f"Check{suffix}.main(new String[0]); System.out.println();")
                expected.append(question["options"][question["answer"]-1])
        source="\n".join(classes)+"\npublic class AllChecks { public static void main(String[] args) {\n"+"\n".join(invocations)+"\n} }"
        with tempfile.TemporaryDirectory(prefix="java-check-",dir=pathlib.Path(__file__).parent) as temp:
            path=pathlib.Path(temp)/"AllChecks.java"
            path.write_text(source,encoding="utf-8")
            subprocess.run([javac,"-encoding","UTF-8",str(path)],check=True,capture_output=True,text=True)
            completed=subprocess.run([java,"-cp",temp,"AllChecks"],check=True,capture_output=True,text=True)
            assert completed.stdout.splitlines()==expected
        java_count=len(expected)

    print(json.dumps({"questions":len(all_questions),"unique_stems":len({q['stem'] for q in all_questions}),
                      "subject_counts":dict(Counter(q['subject'] for q in all_questions)),
                      "sql_executions":sum(x['kind']=='sql' for x in generator.AUDIT),
                      "python_executions":sum(x['kind']=='python' for x in generator.AUDIT),
                      "java_compiled_and_run":java_count,
                      "audit_records_checked":len(generator.AUDIT),
                      "c_note":"C arithmetic, pointers and static-state models checked; no C compiler execution",
                      "status":"passed"},ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
