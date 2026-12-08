"""Independently authored database/programming practice question families.

generate(0..20) produces 20 questions per subject. SQL and Python calculations
are executed while building questions; AUDIT records can be independently rerun.
No third-party exam content or dependencies are used.
"""
from __future__ import annotations

import contextlib
import io
import itertools
import random
import sqlite3
from collections import Counter, deque

AUDIT: list[dict] = []


def _choices(correct, alternatives):
    values = [str(correct)]
    for alternative in alternatives:
        value = str(alternative)
        if value not in values:
            values.append(value)
        if len(values) == 4:
            return values
    raise AssertionError((correct, alternatives))


def _numbers(correct: int, *alternatives: int):
    return _choices(correct, [*alternatives, correct + 1, correct + 2,
                              max(0, correct - 1), correct + 3, correct + 4])


def _rows(rows):
    if not rows:
        return "결과 행 없음"
    return "; ".join("(" + ", ".join("NULL" if x is None else str(x) for x in row)
                     + ")" for row in rows)


def _sql(setup, query, before=""):
    connection = sqlite3.connect(":memory:")
    try:
        connection.executescript(setup)
        if before:
            connection.executescript(before)
        result = connection.execute(query).fetchall()
    finally:
        connection.close()
    AUDIT.append({"kind": "sql", "setup": setup, "before": before,
                  "query": query, "result": result})
    return result


def _py(code):
    output = io.StringIO()
    with contextlib.redirect_stdout(output):
        exec(compile(code, "<original-practice>", "exec"), {})
    result = output.getvalue().strip()
    AUDIT.append({"kind": "python", "code": code, "result": result})
    return result


def _question(subject, number, topic, stem, options, explanation):
    assert len(options) == 4 and len(set(options)) == 4
    return {"subject": subject, "number": number, "topic": topic,
            "stem": stem, "options": options, "answer": 1,
            "explanation": explanation}


def _table(name, columns, rows):
    return f"{name}({', '.join(columns)})의 행: " + _rows(rows)


def _insert(table, rows):
    def literal(value):
        if value is None:
            return "NULL"
        return "'" + value.replace("'", "''") + "'" if isinstance(value, str) else str(value)
    return "INSERT INTO " + table + " VALUES " + ",".join(
        "(" + ",".join(literal(v) for v in row) + ")" for row in rows) + ";"


def _database(r):
    result = []
    def add(n, topic, stem, options, explanation):
        result.append(_question(2, n, topic, stem, options, explanation))

    weights = [3 + r % 5, 5 + r, 8 + r % 7, 12 + 2 * r, 6 + r % 3]
    rows = [(i + 1, weight, "READY" if i != 2 else "DONE")
            for i, weight in enumerate(weights)]
    threshold = 6 + r % 6
    query = f"SELECT SUM(weight) FROM Parcel WHERE state = 'READY' AND weight >= {threshold};"
    answer = _sql("CREATE TABLE Parcel(id INTEGER, weight INTEGER, state TEXT);" + _insert("Parcel", rows), query)[0][0]
    included = [weight for _, weight, state in rows if state == "READY" and weight >= threshold]
    add(1, "조건 검색과 SUM", _table("Parcel", ["id", "weight", "state"], rows)
        + "\n다음 SQL의 결과는?\n" + query,
        _numbers(answer, sum(weights), sum(w for _, w, s in rows if s == "READY"), max(weights)),
        f"READY 상태이면서 무게가 {threshold} 이상인 값은 {', '.join(map(str, included))}입니다. SUM은 이 값들만 더하므로 결과는 {answer}입니다.")

    units = [(1, 20 + r), (2, 35 + 2 * r), (3, 50 + r)]
    orders = [(1, 1 + r % 4), (2, 2 + r % 3), (1, 3), (3, 1 + r % 2)]
    query = "SELECT SUM(p.price * o.qty) FROM Product p JOIN OrderLine o ON p.id = o.product_id;"
    answer = _sql("CREATE TABLE Product(id INTEGER PRIMARY KEY, price INTEGER);CREATE TABLE OrderLine(product_id INTEGER, qty INTEGER);" + _insert("Product", units) + _insert("OrderLine", orders), query)[0][0]
    products = [dict(units)[p] * q for p, q in orders]
    add(2, "동등 조인과 계산", _table("Product", ["id", "price"], units) + "\n"
        + _table("OrderLine", ["product_id", "qty"], orders) + "\n다음 SQL의 결과는?\n" + query,
        _numbers(answer, sum(p for _, p in units), sum(q for _, q in orders), sum(products[:-1])),
        f"상품 식별자가 같은 행을 조인하고 각 주문 수량에 단가를 곱하면 {products}가 됩니다. 이 네 주문 금액을 더한 결과는 {answer}입니다.")

    rows = [("A", 18 + r), ("A", 23 + r % 4), ("B", 27 + r % 6),
            ("B", 9 + 2 * r), ("C", 14 + r), ("C", 16 + r % 3)]
    cutoff = 42 + r % 9
    query = f"SELECT shop, SUM(amount) FROM Sale GROUP BY shop HAVING SUM(amount) >= {cutoff} ORDER BY shop;"
    actual = _sql("CREATE TABLE Sale(shop TEXT, amount INTEGER);" + _insert("Sale", rows), query)
    sums = {k: sum(v for shop, v in rows if shop == k) for k in "ABC"}
    choices = [_rows([(k, v) for k, v in sums.items()]), _rows([(k, v) for k, v in sums.items() if v < cutoff]),
               _rows([(k, v) for k, v in sums.items() if k == "A"]), _rows([(k, v) for k, v in sums.items() if k == "B"]),
               "결과 행 없음", _rows([(k, v) for k, v in sums.items() if k == "C"])]
    add(3, "GROUP BY와 HAVING", _table("Sale", ["shop", "amount"], rows)
        + "\n다음 SQL의 결과 행은?\n" + query, _choices(_rows(actual), choices),
        f"상점별 합계는 A={sums['A']}, B={sums['B']}, C={sums['C']}입니다. HAVING이 합계 {cutoff} 이상인 그룹만 남기고 ORDER BY가 상점 이름순으로 정렬합니다.")

    customers = [(i,) for i in range(1, 5)]
    purchases = [(i + 1, (i % (2 + r % 2)) + 1) for i in range(3 + r)]
    query = "SELECT c.id, COUNT(o.id) FROM Customer c LEFT JOIN Purchase o ON c.id=o.customer_id GROUP BY c.id ORDER BY c.id;"
    actual = _sql("CREATE TABLE Customer(id INTEGER PRIMARY KEY);CREATE TABLE Purchase(id INTEGER PRIMARY KEY,customer_id INTEGER);" + _insert("Customer", customers) + _insert("Purchase", purchases), query)
    missing = [(key, max(1, count)) for key, count in actual]
    add(4, "외부 조인에서 COUNT", _table("Customer", ["id"], customers) + "\n"
        + _table("Purchase", ["id", "customer_id"], purchases)
        + "\n고객별 실제 구매 건수를 구한다. 다음 SQL의 결과는?\n" + query,
        _choices(_rows(actual), [_rows(missing), _rows([(key, count) for key, count in actual if count]),
                                 _rows([(key, len(purchases)) for key, _ in actual]), _rows([(key, 0) for key, _ in actual])]),
        "구매가 없는 고객도 LEFT JOIN 결과에는 남지만 구매 식별자는 NULL이 됩니다. COUNT(o.id)는 NULL을 세지 않으므로 해당 고객의 구매 건수는 0입니다.")

    a, b, c = 30 + 3 * r, 48 + 3 * r, 66 + 3 * r
    rows = [(1, a), (2, None), (3, b), (4, c), (5, None)]
    query = "SELECT COUNT(*), COUNT(score), AVG(score) FROM Review;"
    actual = _sql("CREATE TABLE Review(id INTEGER,score INTEGER);" + _insert("Review", rows), query)[0]
    correct = f"5, 3, {int(actual[2])}"
    add(5, "NULL과 집계 함수", _table("Review", ["id", "score"], rows)
        + "\nAVG의 값은 수학적 값으로 비교한다. 다음 SQL의 세 결과를 순서대로 나열한 것은?\n" + query,
        _choices(correct, [f"5, 5, {(a+b+c)/5:g}", f"3, 3, {b}", f"5, 3, {a+b+c}", f"5, 2, {b}"]),
        f"COUNT(*)는 전체 5행을 세고 COUNT(score)는 NULL이 아닌 3행만 셉니다. AVG도 NULL을 제외하므로 ({a}+{b}+{c})/3={b}입니다.")

    category_count = 2 + r % 5
    rows = [(i + 1, f"C{(i % category_count) + 1}") for i in range(category_count + 2 + r)] + [(100 + r, None)]
    query = "SELECT COUNT(DISTINCT category) FROM Tag;"
    answer = _sql("CREATE TABLE Tag(id INTEGER,category TEXT);" + _insert("Tag", rows), query)[0][0]
    add(6, "DISTINCT와 NULL", _table("Tag", ["id", "category"], rows)
        + "\n다음 SQL의 결과는?\n" + query, _numbers(answer, len(rows), len(rows) - 1, category_count + 1),
        f"중복을 제거한 NULL이 아닌 범주 값은 C1부터 C{category_count}까지입니다. COUNT(DISTINCT category)는 NULL을 포함하지 않아 {answer}를 반환합니다.")

    total = 5 + r % 4
    excluded = {1 + r % total, 1 + (r + 2) % total}
    items = [(10 * (r + 1) + i,) for i in range(1, total + 1)]
    reserved = [(10 * (r + 1) + i,) for i in sorted(excluded)]
    query = "SELECT id FROM Item i WHERE NOT EXISTS (SELECT 1 FROM Booking b WHERE b.item_id=i.id) ORDER BY id;"
    actual = _sql("CREATE TABLE Item(id INTEGER PRIMARY KEY);CREATE TABLE Booking(item_id INTEGER);" + _insert("Item", items) + _insert("Booking", reserved), query)
    add(7, "NOT EXISTS 반조인", _table("Item", ["id"], items) + "\n" + _table("Booking", ["item_id"], reserved)
        + "\n다음 SQL의 결과는?\n" + query,
        _choices(_rows(actual), [_rows(reserved), _rows(items), "결과 행 없음", _rows(actual[:1])]),
        "상관 부질의는 현재 물품 식별자와 일치하는 예약 행이 있는지 확인합니다. NOT EXISTS는 일치하는 예약이 없는 물품만 남깁니다.")

    rows = [(1, "A", 10 + r), (2, "A", 12 + r), (3, "A", 12 + r if r % 2 == 0 else 8 + r),
            (4, "B", 20 + 2 * r), (5, "B", 19 + 2 * r), (6, "B", 20 + 2 * r if r % 3 == 0 else 18 + 2 * r)]
    query = "SELECT id FROM Result x WHERE point=(SELECT MAX(point) FROM Result y WHERE y.team=x.team) ORDER BY id;"
    actual = _sql("CREATE TABLE Result(id INTEGER,team TEXT,point INTEGER);" + _insert("Result", rows), query)
    add(8, "상관 부질의와 최댓값", _table("Result", ["id", "team", "point"], rows)
        + "\n다음 SQL의 결과는?\n" + query,
        _choices(_rows(actual), [_rows([(2,)]), _rows([(4,)]), _rows([(1,), (5,)]), _rows([(i,) for i in range(1, 7)])]),
        "부질의는 바깥 행과 같은 팀의 최고 점수를 계산합니다. 팀별 최고 점수와 같은 모든 행이 선택되므로 공동 1위가 있으면 그 행들도 포함됩니다.")

    left = list(range(r + 1, r + 5 + r % 3))
    right = list(range(r + 3, r + 8 + r % 2))
    operator = "UNION" if r % 2 == 0 else "INTERSECT"
    query = f"SELECT value FROM X {operator} SELECT value FROM Y ORDER BY value;"
    actual = _sql("CREATE TABLE X(value INTEGER);CREATE TABLE Y(value INTEGER);" + _insert("X", [(x,) for x in left]) + _insert("Y", [(x,) for x in right]), query)
    add(9, "SQL 집합 연산", f"X(value)의 값은 {left}, Y(value)의 값은 {right}이다.\n다음 SQL이 반환하는 행 수는?\n" + query,
        _numbers(len(actual), len(left) + len(right), len(set(left) - set(right)), len(set(left) | set(right)) if operator == "INTERSECT" else len(set(left) & set(right))),
        f"{operator}는 {'양쪽 집합에 존재하는 값을 중복 없이 합칩니다' if operator == 'UNION' else '양쪽 집합에 모두 존재하는 값만 남깁니다'}. 결과 값은 {[x[0] for x in actual]}이므로 행 수는 {len(actual)}입니다.")

    rows = [(i, 100 + 10 * i + r) for i in range(1, 6)]
    limit, increase = 1 + r % 4, 7 + r
    update = f"UPDATE Wallet SET credit=credit+{increase} WHERE id <= {limit};"
    query = "SELECT SUM(credit) FROM Wallet;"
    answer = _sql("CREATE TABLE Wallet(id INTEGER PRIMARY KEY, credit INTEGER);" + _insert("Wallet", rows), query, update)[0][0]
    base = sum(x[1] for x in rows)
    add(10, "UPDATE의 영향 범위", _table("Wallet", ["id", "credit"], rows)
        + "\n아래 두 SQL을 순서대로 실행할 때 SELECT 결과는?\n" + update + "\n" + query,
        _numbers(answer, base + increase, base + 5 * increase, base),
        f"조건 id <= {limit}를 만족하는 {limit}행에 각각 {increase}가 더해집니다. 기존 합계 {base}에 {limit}×{increase}를 더하면 {answer}입니다.")

    rows = [(i, 2 + i * 3 + r, "DONE" if (i + r) % 2 == 0 else "WAIT") for i in range(1, 7)]
    cutoff = 10 + r + r % 4
    delete = f"DELETE FROM Task WHERE state='DONE' AND age >= {cutoff};"
    query = "SELECT COUNT(*) FROM Task;"
    answer = _sql("CREATE TABLE Task(id INTEGER,age INTEGER,state TEXT);" + _insert("Task", rows), query, delete)[0][0]
    removed = [row[0] for row in rows if row[2] == "DONE" and row[1] >= cutoff]
    add(11, "DELETE와 논리 조건", _table("Task", ["id", "age", "state"], rows)
        + "\n아래 SQL을 순서대로 실행하면 SELECT 결과는?\n" + delete + "\n" + query,
        _numbers(answer, len(removed), 6, 0),
        f"두 조건을 모두 만족하여 삭제되는 작업 식별자는 {removed}입니다. 따라서 전체 6행에서 {len(removed)}행을 뺀 {answer}행이 남습니다.")

    values = [10 + r, 15 + r % 7, 24 + r, 32 + r % 5, 40 + 2 * r]
    rows = [(i + 1, value) for i, value in enumerate(values)]
    query = "SELECT id FROM Sample WHERE value > (SELECT AVG(value) FROM Sample) ORDER BY id;"
    actual = _sql("CREATE TABLE Sample(id INTEGER,value INTEGER);" + _insert("Sample", rows), query)
    mean = sum(values) / len(values)
    add(12, "스칼라 부질의", _table("Sample", ["id", "value"], rows)
        + "\n다음 SQL의 결과는?\n" + query,
        _choices(_rows(actual), [_rows([(1,), (2,)]), _rows([(5,)]), _rows([(i,) for i in range(1, 6)]), "결과 행 없음"]),
        f"내부 SELECT가 계산하는 전체 평균은 {mean:g}입니다. 외부 SELECT는 이 평균보다 엄격히 큰 값의 식별자만 선택합니다.")

    attributes = set("ABCDEF")
    dependencies = [(set("A"), set("B")), (set("C"), set("D")), (set("E"), set("F"))]
    # Each round chooses a genuinely different set of functional dependencies.
    extras = [(set("B"), set("A")), (set("D"), set("C")), (set("F"), set("E")),
              (set("A"), set("C")), (set("C"), set("E"))]
    dependencies += [dep for bit, dep in enumerate(extras) if (r + 1) & (1 << bit)]
    def closure(values):
        reached = set(values)
        while True:
            previous = set(reached)
            for lhs, rhs in dependencies:
                if lhs <= reached:
                    reached |= rhs
            if reached == previous:
                return reached
    keys = []
    for size in range(1, 7):
        for combo in itertools.combinations(sorted(attributes), size):
            candidate = set(combo)
            if not any(key <= candidate for key in keys) and closure(candidate) == attributes:
                keys.append(candidate)
    fd_text = ", ".join("".join(sorted(a)) + "→" + "".join(sorted(b)) for a, b in dependencies)
    key_text = ", ".join("{" + ",".join(sorted(k)) + "}" for k in keys)
    add(13, "함수 종속성과 후보키", f"관계 R(A,B,C,D,E,F)에 주어진 함수 종속성은 {fd_text}뿐이다(이들로부터 유도되는 종속성은 성립한다). 후보키의 개수는?",
        _numbers(len(keys), 6, 1, 2, 4, 8),
        f"전체 속성을 결정하면서 더 줄일 수 없는 속성 집합은 {key_text}입니다. 각 집합의 폐포가 ABCDEF 전체가 되고 진부분집합은 그렇지 않으므로 후보키는 {len(keys)}개입니다.")

    dependency_types = [(r // (3 ** i)) % 3 for i in range(3)]
    determinants = ["A", "B", "AB"]
    fd_text = ", ".join(f"{determinants[t]}→{attr}" for attr, t in zip("CDE", dependency_types))
    partial = [attr for attr, t in zip("CDE", dependency_types) if t < 2]
    add(14, "부분 함수 종속과 제2정규형", "원자값으로 이루어진 R(A,B,C,D,E)의 유일한 후보키는 {A,B}이다. "
        + f"비키 속성에 대한 기본 함수 종속성은 {fd_text}이며, 별도의 추가 종속성은 없다. 키의 진부분집합에 부분 함수 종속되어 제2정규형을 위반하는 비키 속성은 몇 개인가?",
        _numbers(len(partial), 3, 2, 1, 0),
        f"A 또는 B만으로 결정되는 비키 속성은 {','.join(partial) if partial else '없음'}입니다. AB 전체가 필요한 속성은 완전 함수 종속이므로 부분 종속 속성 수 {len(partial)}만 세어야 합니다.")

    stores = 2 + r % 4
    staff = [2 + r + i * 2 for i in range(stores)]
    total = sum(staff)
    add(15, "정규화와 중복 저장", f"직원(직원ID,지점ID,지점주소)에서 직원ID→지점ID, 지점ID→지점주소가 성립한다. 지점 {stores}곳에 소속된 직원 수는 차례대로 {staff}명이며, 각 직원 행에 주소를 하나씩 저장했다. 직원(직원ID,지점ID)과 지점(지점ID,지점주소)으로 분해하면 주소를 저장하는 셀의 수가 몇 개 줄어드는가?",
        _numbers(total - stores, total, stores, total + stores),
        f"분해 전에는 직원 {total}명의 각 행에 주소가 있어 {total}개 셀에 저장됩니다. 분해 후에는 지점별 한 번씩 {stores}개 셀만 필요하므로 {total-stores}개 줄어듭니다.")

    initial, first, second = 150 + 7 * r, 11 + r, 5 + r % 7
    sequence = f"BEGIN;\nUPDATE Balance SET amount=amount-{first};\nSAVEPOINT midway;\nUPDATE Balance SET amount=amount+{second};\nROLLBACK TO midway;\nRELEASE midway;\nCOMMIT;"
    answer = _sql(f"CREATE TABLE Balance(amount INTEGER);INSERT INTO Balance VALUES({initial});", "SELECT amount FROM Balance;", sequence)[0][0]
    add(16, "저장점과 부분 롤백", f"SQLite의 Balance에는 amount={initial}인 한 행이 있다. 다른 접속의 변경은 없다. 다음 문장을 순서대로 성공적으로 실행한 뒤 amount는?\n" + sequence,
        _numbers(answer, initial, initial - first + second, initial + second),
        f"저장점을 만들기 전에 차감한 {first}는 ROLLBACK TO midway의 취소 범위에 포함되지 않습니다. 저장점 뒤에 더한 {second}만 취소되어 {initial}-{first}={answer}가 커밋됩니다.")

    initial, delta1, delta2 = 300 + r * 13, 15 + r * 2, 8 + r
    add(17, "분실 갱신", f"잔액은 {initial}이다. T1과 T2가 모두 이 값을 읽어 지역 변수에 보관했다. T1은 지역 변수에 {delta1}를 더한 값을 저장하고 커밋했다. 이어 T2가 자신이 읽었던 지역 변수에서 {delta2}를 뺀 값을 잔액 열에 그대로 덮어쓰고 커밋했다. 충돌 감지나 재시도가 없었다면 최종 잔액은?",
        _numbers(initial - delta2, initial + delta1 - delta2, initial + delta1, initial),
        f"T2는 T1의 갱신 값을 다시 읽지 않고 최초 잔액 {initial}에 근거해 계산했습니다. 따라서 마지막 저장 값은 {initial}-{delta2}={initial-delta2}이며 T1의 증가분은 분실됩니다.")

    a, b = 40 + r * 3, 80 + r * 2
    after_a, after_b = a + 9 + r, b - 7 - r % 4
    committed1, committed2 = r % 2 == 0, r % 3 == 0
    final = (after_a if committed1 else a, after_b if committed2 else b)
    text1, text2 = "커밋 기록 있음" if committed1 else "커밋 기록 없음", "커밋 기록 있음" if committed2 else "커밋 기록 없음"
    add(18, "로그 기반 UNDO와 REDO", f"장애 전 로그에는 T1: A의 변경 전 {a}, 변경 후 {after_a}, {text1}; T2: B의 변경 전 {b}, 변경 후 {after_b}, {text2}가 남았다. 복구 규칙은 '커밋된 거래는 변경 후 값으로 REDO, 커밋되지 않은 거래는 변경 전 값으로 UNDO'이다. 두 거래는 서로 다른 항목만 변경했다. 복구 후 (A, B)는?",
        _choices(str(final), [str((a, b)), str((after_a, after_b)), str((after_a, b)), str((a, after_b)), str((b, a))]),
        f"T1은 {'REDO 대상이므로 변경 후' if committed1 else 'UNDO 대상이므로 변경 전'} 값 {final[0]}을 남깁니다. T2는 {'REDO 대상이므로 변경 후' if committed2 else 'UNDO 대상이므로 변경 전'} 값 {final[1]}을 남깁니다.")

    step, start, count = 2 + r % 4, 10 + r, 12 + r % 5
    keys = [start + step * i for i in range(count)]
    low, high = start + (r % 4) * step + 1, start + (7 + r % 5) * step
    qualifying = [k for k in keys if low <= k <= high]
    add(19, "B+트리 범위 검색", f"B+트리 보조 인덱스의 리프에는 중복 없는 키 {keys}가 오름차순으로 저장되어 있다. 조건 key >= {low} AND key <= {high}를 만족하는 리프의 데이터 항목 수는? 노드 접근 횟수가 아니라 조건에 맞는 키의 개수를 센다.",
        _numbers(len(qualifying), count, len(qualifying) + 1, max(0, len(qualifying) - 1)),
        f"범위의 양 끝을 포함하여 선택되는 키는 {qualifying}입니다. B+트리의 정렬된 리프에서 이 구간을 확인하면 조건을 만족하는 항목은 {len(qualifying)}개입니다.")

    child_count = 4 + r % 7
    rows = [(i, 1 if (i + r) % 3 else 2) for i in range(1, child_count + 1)]
    action = "CASCADE" if r % 2 == 0 else "SET NULL"
    setup = f"PRAGMA foreign_keys=ON;CREATE TABLE Parent(id INTEGER PRIMARY KEY);CREATE TABLE Child(id INTEGER PRIMARY KEY,parent_id INTEGER REFERENCES Parent(id) ON DELETE {action});INSERT INTO Parent VALUES(1),(2);" + _insert("Child", rows)
    actual = _sql(setup, "SELECT COUNT(*), COUNT(parent_id) FROM Child;", "DELETE FROM Parent WHERE id=1;")[0]
    removed = sum(1 for _, parent in rows if parent == 1)
    add(20, "참조 무결성 삭제 동작", f"Parent의 기본키 id에는 1과 2가 있다. Child.parent_id는 NULL을 허용하는 외래키이고 ON DELETE {action}가 적용되며 참조 무결성 검사가 켜져 있다.\n"
        + _table("Child", ["id", "parent_id"], rows)
        + "\nParent에서 id=1을 삭제한 뒤 SELECT COUNT(*), COUNT(parent_id) FROM Child;의 결과는?",
        _choices(f"{actual[0]}, {actual[1]}", [f"{child_count}, {child_count}", f"{child_count-removed}, {child_count-removed}", f"{child_count}, {child_count-removed}", "0, 0", f"{removed}, {child_count}"]),
        f"부모 1을 참조하는 자식 행은 {removed}개입니다. {'CASCADE가 이 행들을 함께 삭제하므로 두 COUNT 값이 같아집니다' if action == 'CASCADE' else 'SET NULL은 행을 남기고 외래키만 NULL로 바꾸므로 COUNT(*)에는 남고 COUNT(parent_id)에는 포함되지 않습니다'}.")
    return result


def _rr(bursts, quantum):
    remaining = list(bursts)
    queue = deque(range(len(bursts)))
    time, completion = 0, {}
    trace = []
    while queue:
        job = queue.popleft()
        used = min(quantum, remaining[job])
        trace.append((job, time, time + used))
        time += used
        remaining[job] -= used
        if remaining[job]:
            queue.append(job)
        else:
            completion[job] = time
    return completion, trace


def _sjf(arrivals, bursts):
    pending = set(range(len(bursts)))
    time, starts, order = 0, {}, []
    while pending:
        ready = [i for i in pending if arrivals[i] <= time]
        if not ready:
            time = min(arrivals[i] for i in pending)
            ready = [i for i in pending if arrivals[i] <= time]
        job = min(ready, key=lambda i: (bursts[i], arrivals[i], i))
        starts[job] = time
        order.append(job)
        time += bursts[job]
        pending.remove(job)
    return starts, order


def _programming(r):
    result = []
    def add(n, topic, stem, options, explanation):
        result.append(_question(3, n, topic, stem, options, explanation))
    def python_question(n, topic, code, alternatives, explanation):
        actual = _py(code)
        options = _numbers(int(actual), *alternatives) if isinstance(alternatives[0], int) else _choices(actual, alternatives)
        add(n, topic, "다음 Python 3 코드의 출력은?\n" + code, options, explanation(actual))

    values = [3+r, 6+r*2, 8+r, 11+r*3, 14+r]
    divisor = 2 + r % 3
    code = f"values = {values}\ntotal = 0\nfor value in values:\n    if value % {divisor} == 0:\n        total += value // {divisor}\nprint(total)"
    chosen = [v for v in values if v % divisor == 0]
    python_question(1, "반복과 나머지 조건", code, [sum(values), sum(chosen), len(chosen)],
                    lambda a: f"{divisor}로 나누어떨어지는 값은 {chosen}입니다. 각 값을 {divisor}로 정수 나눗셈한 몫을 누적하므로 출력은 {a}입니다.")

    outer, inner, modulus = 3 + r % 5, 4 + r // 3, 2 + r % 4
    code = f"total = 0\nfor i in range(1, {outer+1}):\n    for j in range(1, {inner+1}):\n        if (i + j) % {modulus} == 0:\n            total += i\nprint(total)"
    pairs = [(i,j) for i in range(1, outer+1) for j in range(1,inner+1) if (i+j)%modulus == 0]
    python_question(2, "중첩 반복문", code, [len(pairs), outer*inner, sum(i+j for i,j in pairs)],
                    lambda a: f"i+j가 {modulus}의 배수인 (i,j) 조합은 {len(pairs)}개입니다. 조건을 만족할 때마다 j가 아닌 i를 더한 누적값은 {a}입니다.")

    word = "ALGORITHMDATABASE"
    start, stop, step = r % 7, 10 + r // 7, 2 + r % 3
    code = f"text = {word!r}\nprint(text[{start}:{stop}:{step}])"
    alternatives = [word[start:stop], word[start+1:stop:step], word[start:stop:step][::-1], word[:3], word[-3:], word[start:stop:step] + word[stop]]
    python_question(3, "문자열 슬라이싱", code, alternatives,
                    lambda a: f"선택되는 인덱스는 {list(range(start, stop, step))}입니다. 끝 인덱스 {stop}은 포함하지 않으므로 이 위치의 문자를 이어 {a}를 출력합니다.")

    n, step = 7 + r, 2 + r % 3
    code = f"def collect(n):\n    if n <= 0:\n        return 0\n    return n + collect(n - {step})\nprint(collect({n}))"
    terms = list(range(n,0,-step))
    python_question(4, "재귀와 종료 조건", code, [n, len(terms), n*(n+1)//2],
                    lambda a: f"양수인 호출 인수 {terms}가 더해지고 0 이하가 되면 0을 반환합니다. 따라서 합계 {a}가 출력되며 음수 인수는 합산되지 않습니다.")

    base, append, replace = 2+r, 10+2*r, 30+r
    code = f"a = [[{base}], [{base+3}]]\nb = a.copy()\nb[0].append({append})\nb[1] = [{replace}]\nprint(sum(a[0]) + sum(a[1]))"
    python_question(5, "얕은 복사와 참조", code, [base+append+replace, base+base+3, replace+append],
                    lambda a: f"얕은 복사 뒤 a[0]과 b[0]은 같은 내부 리스트를 참조하여 append가 a에도 반영됩니다. b[1]에 새 리스트를 대입하는 것은 a[1]을 바꾸지 않아 출력은 {a}입니다.")

    rng = random.Random(6100+r)
    values = [rng.choice([1,2,3,4]) for _ in range(7 + r % 7)]
    target = 1+r%4
    code = f"values = {values}\ncounts = {{}}\nfor value in values:\n    counts[value] = counts.get(value, 0) + 1\nprint(counts.get({target}, 0))"
    python_question(6, "딕셔너리 빈도 집계", code, [len(values), len(set(values)), values.count(target)+1],
                    lambda a: f"각 값이 등장할 때 해당 키의 누적 횟수를 1 증가시킵니다. {target}의 등장 횟수는 {a}이므로 그 값이 출력됩니다.")

    raw = str(4+r) if r % 3 == 0 else f"{r+2}x"
    offset = 3+r
    code = f"result = 0\ntry:\n    result = int({raw!r}) + {offset}\nexcept ValueError:\n    result = {offset} * 2\nfinally:\n    result += {2+r%4}\nprint(result)"
    python_question(7, "예외 처리와 finally", code, [offset*2, offset, 4+r+offset],
                    lambda a: f"{'문자열을 정수로 변환할 수 있어 try의 계산을 실행합니다' if r%3 == 0 else '숫자 뒤에 x가 있어 ValueError가 발생하고 except의 계산을 실행합니다'}. 그 뒤 finally가 항상 실행되어 {2+r%4}를 더하므로 출력은 {a}입니다.")

    count, capacity = 23+2*r, 4+r%5
    answer = count//capacity + count%capacity
    code = f"#include <stdio.h>\nint main(void) {{\n    int count = {count};\n    int capacity = {capacity};\n    printf(\"%d\", count / capacity + count % capacity);\n    return 0;\n}}"
    add(8, "C 정수 나눗셈", "다음 C 코드의 출력은?\n"+code,
        _numbers(answer, count//capacity, count%capacity, count+capacity),
        f"두 피연산자가 양의 정수이므로 나눗셈 몫은 {count//capacity}, 나머지는 {count%capacity}입니다. 두 값을 더한 {answer}가 출력됩니다.")
    AUDIT.append({"kind":"c_int", "values":(count,capacity), "result":answer})

    values = [5+r, 11+2*r, 18+r, 26+3*r, 35+r]
    start, offset, increment = 1+r%2, 1+r%2, 3+r
    index = start+offset
    answer = values[index]+increment
    code = f"#include <stdio.h>\nint main(void) {{\n    int values[] = {{{', '.join(map(str,values))}}};\n    int *p = &values[{start}];\n    *(p + {offset}) += {increment};\n    printf(\"%d\", values[{index}]);\n    return 0;\n}}"
    add(9, "C 배열과 포인터", "다음 C 코드의 출력은?\n"+code,
        _numbers(answer, values[start]+increment, values[index], values[start]),
        f"p는 values[{start}]를 가리키므로 p+{offset}는 values[{index}]를 가리킵니다. 그 원소에 {increment}를 더하면 {answer}가 됩니다.")
    AUDIT.append({"kind":"c_pointer", "values":(values,start,offset,increment), "result":answer})

    x,y,shift = 10+r*3, 21+r*2, 1+r%3
    answer = ((x&y)<<shift) | 1
    code = f"#include <stdio.h>\nint main(void) {{\n    unsigned int x = {x}u;\n    unsigned int y = {y}u;\n    printf(\"%u\", ((x & y) << {shift}) | 1u);\n    return 0;\n}}"
    add(10, "C 비트 연산", "다음 C 코드의 출력은? 모든 중간값은 unsigned int의 표현 범위 안이다.\n"+code,
        _numbers(answer, (x|y)<<shift, (x^y)|1, (x&y)|1),
        f"x & y는 {x&y}이고 이를 왼쪽으로 {shift}비트 이동하면 {(x&y)<<shift}입니다. 마지막으로 최하위 비트를 OR로 1로 설정하므로 {answer}가 출력됩니다.")
    AUDIT.append({"kind":"c_bit", "values":(x,y,shift), "result":answer})

    initial, increment, calls = 2+r, 1+r%4, 3+r%3
    answer = calls*initial + increment*calls*(calls+1)//2
    code = f"#include <stdio.h>\nint next(void) {{\n    static int value = {initial};\n    value += {increment};\n    return value;\n}}\nint main(void) {{\n    int total = 0;\n    for (int i = 0; i < {calls}; i++) {{\n        total += next();\n    }}\n    printf(\"%d\", total);\n    return 0;\n}}"
    terms = [initial+increment*i for i in range(1,calls+1)]
    add(11, "C 정적 지역 변수", "다음 C99 이상 코드의 출력은?\n"+code,
        _numbers(answer, (initial+increment)*calls, terms[-1], calls*initial),
        f"static 지역 변수는 호출이 끝나도 값을 유지하므로 반환값은 차례대로 {terms}입니다. 반복문은 이 반환값들을 모두 더하여 {answer}를 출력합니다.")
    AUDIT.append({"kind":"c_static", "values":(initial,increment,calls), "result":answer})

    values = [r+2, r*2+5, r+8, r*3+9, r+14]
    divisor = 2+r%4
    answer = sum(v for v in values if v%divisor != 0)
    code = f"public class Main {{\n    public static void main(String[] args) {{\n        int[] values = {{{', '.join(map(str,values))}}};\n        int total = 0;\n        for (int value : values) {{\n            if (value % {divisor} == 0) continue;\n            total += value;\n        }}\n        System.out.print(total);\n    }}\n}}"
    included = [v for v in values if v%divisor != 0]
    add(12, "Java 반복문과 continue", "다음 Java 코드의 출력은?\n"+code,
        _numbers(answer, sum(values), sum(v for v in values if v%divisor==0), len(included)),
        f"{divisor}의 배수는 continue로 이번 반복의 덧셈을 건너뜁니다. 실제로 더하는 값은 {included}이므로 합계는 {answer}입니다.")
    AUDIT.append({"kind":"java_loop", "values":(values,divisor), "result":answer})

    parent, child, multiplier = 3+r, 8+2*r, 2+r%4
    answer = parent+child*multiplier
    code = f"class Parent {{\n    int value = {parent};\n    int read() {{ return value; }}\n}}\nclass Child extends Parent {{\n    int value = {child};\n    @Override int read() {{ return value * {multiplier}; }}\n}}\npublic class Main {{\n    public static void main(String[] args) {{\n        Parent item = new Child();\n        System.out.print(item.value + item.read());\n    }}\n}}"
    add(13, "Java 필드와 동적 메서드 호출", "다음 Java 코드의 출력은?\n"+code,
        _numbers(answer, child+child*multiplier, parent+parent, parent+parent*multiplier),
        f"필드 item.value는 참조 변수의 선언형 Parent를 기준으로 선택되어 {parent}입니다. 재정의한 메서드는 실제 객체 Child에서 실행되므로 {child}×{multiplier}를 반환하여 합은 {answer}입니다.")
    AUDIT.append({"kind":"java_dispatch", "values":(parent,child,multiplier), "result":answer})

    values = [4+r, 10+2*r, 17+r, 25+3*r, 40+r]
    operations = [("push",values[0]),("push",values[1]),("push",values[2]),("pop",None),
                  ("push",values[3]),("pop",None), ("push",values[4])]
    if r % 2:
        operations.insert(4,("pop",None))
        operations.insert(5,("push",values[2]+1))
    stack = []
    for action,value in operations:
        if action == "push": stack.append(value)
        else: stack.pop()
    correct = f"{stack[-1]}, {stack[-2]}"
    operation_text = " → ".join(f"push({v})" if op=="push" else "pop()" for op,v in operations)
    add(14, "스택의 후입선출", f"빈 스택에서 다음 연산을 왼쪽부터 실행한다. pop()의 반환값은 버린다.\n{operation_text}\n이어서 pop()을 두 번 수행할 때 반환되는 값을 순서대로 나열한 것은?",
        _choices(correct,[f"{stack[0]}, {stack[-1]}", f"{values[3]}, {values[2]}", f"{stack[-2]}, {stack[-1]}", f"{values[0]}, {values[1]}"]),
        f"주어진 연산 후 스택을 바닥부터 나열하면 {stack}입니다. 가장 나중에 들어온 위쪽 항목부터 제거하므로 {correct} 순서입니다.")
    AUDIT.append({"kind":"stack", "operations":operations, "result":correct})

    a,b,c,d,e = [r+3, r+9, r+15, r+22, r+31]
    operations = [("enqueue",a),("enqueue",b),("dequeue",None),("enqueue",c),("enqueue",d)]
    if r%3==0: operations.append(("dequeue",None))
    operations.append(("enqueue",e))
    queue = deque()
    for action,value in operations:
        if action == "enqueue": queue.append(value)
        else: queue.popleft()
    correct = f"{queue[0]}, {queue[1]}"
    operation_text = " → ".join(f"enqueue({v})" if op=="enqueue" else "dequeue()" for op,v in operations)
    add(15, "큐의 선입선출", f"용량이 충분한 빈 큐에 다음 연산을 수행한다. dequeue()의 반환값은 버린다.\n{operation_text}\n이어서 dequeue() 두 번의 반환값은 순서대로 무엇인가?",
        _choices(correct, [f"{queue[-1]}, {queue[-2]}", f"{a}, {b}", f"{queue[1]}, {queue[0]}", f"{d}, {e}"]),
        f"주어진 연산 후 큐의 앞에서 뒤 순서는 {list(queue)}입니다. 먼저 들어와 남아 있는 항목부터 꺼내므로 {correct}가 반환됩니다.")
    AUDIT.append({"kind":"queue", "operations":operations, "result":correct})

    bursts = [5+r%7, 3+(r*2)%8, 4+r//3]
    quantum, target = 2+r%4, 1+r%2
    completion, trace = _rr(bursts,quantum)
    answer = completion[target]
    trace_text = ", ".join(f"{'ABC'[i]}({start}~{end})" for i,start,end in trace)
    add(16, "라운드 로빈 스케줄링", f"프로세스 A, B, C가 모두 시각 0에 도착하며 최초 준비 큐 순서도 A→B→C이다. CPU 실행 시간은 각각 {bursts}이고 시간 할당량은 {quantum}이다. 문맥 교환 시간과 입출력 대기는 없으며, 미완료 프로세스는 할당량 사용 후 큐 뒤로 간다. {'ABC'[target]}의 완료 시각은?",
        _numbers(answer, sum(bursts), bursts[target], sum(bursts[:target+1])),
        f"실행 구간은 {trace_text}입니다. {'ABC'[target]}의 남은 실행 시간이 0이 되는 구간의 끝은 시각 {answer}입니다.")
    AUDIT.append({"kind":"rr", "bursts":bursts, "quantum":quantum,"target":target,"result":answer})

    arrivals = [0,1+r%3,2+r%4,3+r%5]
    bursts = [4+r%6,2+r%5,1+(r*3)%7,3+(r*2)%6]
    target = 1+r%3
    starts, order = _sjf(arrivals,bursts)
    answer = starts[target]-arrivals[target]
    add(17, "비선점 SJF 대기 시간", f"프로세스 A,B,C,D의 (도착 시각,CPU 실행 시간)은 각각 {list(zip(arrivals,bursts))}이다. 비선점 SJF를 적용하며 준비된 프로세스 중 실행 시간이 짧은 것을 고른다. 동률이면 도착이 빠른 순서, 그것도 같으면 알파벳순으로 고른다. 문맥 교환과 입출력 대기는 없다. {'ABCD'[target]}의 대기 시간은?",
        _numbers(answer, starts[target], bursts[target], starts[target]+bursts[target]-arrivals[target]),
        f"실행 순서는 {'→'.join('ABCD'[i] for i in order)}이고 {'ABCD'[target]}는 시각 {starts[target]}에 시작합니다. 도착 시각 {arrivals[target]}부터 기다렸으므로 대기 시간은 {answer}입니다.")
    AUDIT.append({"kind":"sjf", "arrivals":arrivals,"bursts":bursts,"target":target,"result":answer})

    rng = random.Random(7100+r)
    references = [rng.randrange(1,6) for _ in range(9+r%4)]
    capacity = 2+r%3
    pages, faults, fault_flags = [],0,[]
    for page in references:
        missed = page not in pages
        fault_flags.append(missed)
        if missed:
            faults += 1
            if len(pages)==capacity: pages.pop(0)
        else: pages.remove(page)
        pages.append(page)
    add(18, "LRU 페이지 교체", f"처음에는 비어 있는 페이지 프레임 {capacity}개를 사용한다. 페이지 참조열은 {references}이며 LRU(가장 오랫동안 사용하지 않은 페이지 교체)를 적용한다. 최초 적재도 페이지 부재로 셀 때 총 페이지 부재 횟수는?",
        _numbers(faults, len(references), len(set(references)), len(references)-faults),
        f"참조 순서대로 부재 여부를 표시하면 {['부재' if x else '적중' for x in fault_flags]}입니다. 적중할 때도 최근 사용 순서를 갱신하여 부재가 총 {faults}번 발생합니다.")
    AUDIT.append({"kind":"lru", "references":references,"capacity":capacity,"result":faults})

    original_prefix, new_prefix = 18+r%7, 25+r//7
    subnet_count = 1 << (new_prefix-original_prefix)
    add(19, "IPv4 서브넷 분할", f"IPv4 /{original_prefix} 주소 블록 하나를 빠짐없이 같은 크기의 /{new_prefix} 블록들로 나누려고 한다. 부분 블록을 모두 사용하며 서브넷 0도 허용한다. 만들어지는 서브넷은 총 몇 개인가?",
        _numbers(subnet_count, 1<<(32-new_prefix), new_prefix-original_prefix, 1<<(32-original_prefix)),
        f"네트워크 접두사 길이가 {original_prefix}에서 {new_prefix}로 늘어 추가로 {new_prefix-original_prefix}비트를 구분에 사용합니다. 가능한 조합은 2^{new_prefix-original_prefix}={subnet_count}개입니다.")
    AUDIT.append({"kind":"subnets","prefixes":(original_prefix,new_prefix),"result":subnet_count})

    seq, first, second, third = 1000+100*r, 80+3*r, 50+r, 30+2*r
    add(20, "TCP 누적 확인 응답", f"TCP 수신자가 다음에 기대하는 데이터 바이트의 순서 번호는 {seq}이다. 송신자는 길이가 차례대로 {first}, {second}, {third}바이트인 연속한 세 데이터 세그먼트를 전송했다. 첫째와 셋째는 도착했으나 둘째는 아직 도착하지 않았다. SYN·FIN과 순서 번호 순환은 없고 누적 ACK만 고려한다. 수신자가 보낼 ACK 번호는?",
        _numbers(seq+first, seq+first+second+third, seq+first+second, seq),
        f"첫 세그먼트를 받으면 연속 수신이 완료된 구간 바로 다음 번호가 {seq}+{first}={seq+first}입니다. 셋째가 도착해도 둘째 구간의 빈틈이 남아 있으므로 누적 ACK는 그 번호를 유지합니다.")
    AUDIT.append({"kind":"tcp_ack","values":(seq,first,second,third),"result":seq+first})
    return result


def generate(round_index: int) -> list[dict]:
    """Return forty questions for one zero-based round, without global IDs."""
    if isinstance(round_index, bool) or not isinstance(round_index, int) or not 0 <= round_index < 21:
        raise ValueError("round_index must be an integer from 0 through 20")
    return _database(round_index) + _programming(round_index)
