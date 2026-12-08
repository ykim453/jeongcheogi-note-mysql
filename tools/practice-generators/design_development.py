"""Independently authored information-processing practice questions.

No past-exam text is used. Each round has twenty design and twenty development
questions. Numerical answers are derived from the displayed data. Categorical
families use seven distinct cases and vary the task: concept, interpretation,
or justification. The caller assigns global IDs and permutes the options.
"""
from __future__ import annotations

import itertools
import json


def _choices(correct, candidates):
    result = [correct]
    for candidate in candidates:
        if candidate not in result:
            result.append(candidate)
        if len(result) == 4:
            return result
    raise ValueError(f"Need three distinct distractors: {correct!r}")


def _q(subject, number, topic, stem, correct, distractors, explanation):
    return dict(subject=subject, number=number, topic=topic, stem=stem,
                options=_choices(correct, distractors), answer=1,
                explanation=explanation)


def _num(subject, number, topic, stem, result, explanation, unit="", alternatives=None):
    candidates = alternatives or [result - 1, result + 1, result * 2, result + 2, result + 3]
    return _q(subject, number, topic, stem, f"{result}{unit}",
              [f"{x}{unit}" for x in candidates if x >= 0], explanation)


def _cat(subject, number, round_index, topic, bank):
    i = round_index % 7
    mode = round_index // 7
    case, label, interpretation, reason = bank[i]
    others = [bank[(i + k) % len(bank)] for k in range(1, len(bank))
              if bank[(i + k) % len(bank)][1] != label]
    if mode == 0:
        stem = case + "\n이 상황의 핵심을 가장 직접적으로 나타내는 개념은?"
        correct = label
        distractors = [row[1] for row in others]
    elif mode == 1:
        stem = case + "\n제시된 상황에 대한 설계·검증 판단으로 가장 적절한 것은?"
        correct = interpretation
        distractors = [row[2] for row in others]
    else:
        stem = case + f"\n검토자는 다음과 같이 판단했다.\n'{interpretation}'\n이 판단을 뒷받침하는 근거는?"
        correct = reason
        distractors = [row[3] for row in others]
    explanation = f"이 사례에서 핵심 개념은 {label}입니다. {reason} 따라서 '{interpretation}'라는 판단이 제시된 조건에 부합합니다."
    return _q(subject, number, topic, stem, correct, distractors, explanation)


REQUIREMENTS = [
    ("도서관 앱은 대출 중인 책에 예약을 걸고 앞선 예약자가 취소하면 다음 이용자에게 순서를 넘겨야 한다.",
     "기능 요구사항", "예약 등록·취소와 순번 변경이라는 시스템의 동작을 구현해야 한다.",
     "사용자 요청에 따라 시스템이 수행할 동작을 정한 항목은 기능 요구사항이다."),
    ("공동 주문 앱은 동시 접속 300명 조건에서 장바구니 합계 응답의 95%를 800ms 이내에 제공해야 한다.",
     "성능 요구사항", "정해진 부하에서 응답 시간 분포가 기준을 만족하는지 측정해야 한다.",
     "처리 시간과 처리량처럼 실행 효율에 관한 수치 조건은 성능 요구사항이다."),
    ("사내 결재 앱은 결재 문서의 작성자와 지정 결재자만 본문을 조회하도록 제한해야 한다.",
     "보안 요구사항", "사용자별 접근 권한을 확인하여 허용되지 않은 본문 조회를 차단해야 한다.",
     "누가 어떤 정보에 접근할 수 있는지를 제한하는 조건은 정보 보호를 위한 보안 요구사항이다."),
    ("무인 보관함 서비스는 한 서버가 멈추더라도 다른 서버를 통해 물품 반환 요청을 계속 받아야 한다.",
     "가용성 요구사항", "일부 구성요소가 고장 나도 필요한 서비스를 제공하도록 설계해야 한다.",
     "장애가 발생한 상황에서도 사용자가 서비스를 이용할 수 있어야 한다는 조건은 가용성에 관한 것이다."),
    ("주차 정산기의 처음 사용하는 이용자 10명 중 9명 이상이 안내자의 도움 없이 1분 안에 결제를 완료해야 한다.",
     "사용성 요구사항", "실제 이용자가 목표 작업을 이해하고 완료하는지를 관찰해야 한다.",
     "사용자가 제품을 배우고 목표 작업을 수행하는 데 드는 노력과 성공률은 사용성 판단에 해당한다."),
    ("회의실 앱은 기존 출입 관리 시스템이 정한 메시지 형식으로 출입 허가 정보를 주고받아야 한다.",
     "상호운용성 요구사항", "다른 시스템과 정해진 형식·의미로 정보를 교환할 수 있어야 한다.",
     "서로 다른 시스템이 정보를 교환하고 그 결과를 활용하는 능력은 상호운용성이다."),
    ("지역 상품권 앱은 수수료율을 바꾸더라도 계산 규칙 한 곳만 수정하면 되고 화면·저장소 코드는 변경하지 않아야 한다.",
     "유지보수성 요구사항", "정책 변경의 영향 범위를 작게 유지하도록 책임과 의존을 나누어야 한다.",
     "결함 수정이나 정책 변경을 적은 영향과 노력으로 수행할 수 있는 정도는 유지보수성과 관련된다."),
]

RELATIONS = [
    ("모델에서 자전거 대여권은 이용권의 한 종류이다. 자전거 대여권은 이용권에 약속된 속성과 동작을 이어받는다.",
     "일반화", "자전거 대여권에서 이용권을 향하는 상속 관계를 표현한다.",
     "구체적인 분류가 더 일반적인 분류의 특성을 이어받는 관계는 일반화이다."),
    ("이메일 알림 클래스는 '발송 가능' 인터페이스가 선언한 send 동작을 구현한다. 인터페이스 자체는 구현 코드를 갖지 않는다.",
     "실체화", "이메일 알림 클래스가 인터페이스의 계약을 구현함을 표현한다.",
     "명세나 인터페이스에 약속된 동작을 구체적인 구현이 실현하는 관계는 실체화이다."),
    ("설계상 여행 일정의 날짜별 항목은 한 일정에만 소속된다. 일정을 영구 제거하면 그 안의 항목 객체도 함께 제거된다.",
     "합성", "전체인 여행 일정 쪽에 채워진 마름모를 둔다.",
     "부분을 공유하지 않고 전체에 소유시키며 생명주기를 결합한 전체·부분 관계는 합성이다."),
    ("동아리 객체는 회원 객체들의 목록을 갖지만 회원은 여러 동아리에 참여할 수 있다. 동아리를 삭제해도 회원 객체는 유지된다.",
     "공유 집합", "전체인 동아리 쪽에 빈 마름모로 느슨한 전체·부분 관계를 나타낼 수 있다.",
     "부분을 독립적으로 유지하고 공유할 수 있는 느슨한 전체·부분 관계는 공유 집합으로 표현할 수 있다."),
    ("운송 요청 클래스의 메서드는 인자로 받은 거리 계산기를 잠깐 호출한다. 계산기를 속성으로 보관하거나 소유하지 않는다.",
     "의존", "운송 요청이 일시적으로 사용하는 거리 계산기 방향으로 의존을 표현한다.",
     "한 요소가 다른 요소의 서비스를 일시적으로 사용하여 그 변경의 영향을 받을 수 있는 관계는 의존이다."),
    ("'예약 확정' 유스케이스는 실행할 때마다 반드시 '잔여 좌석 확인' 유스케이스의 동작을 포함한다.",
     "include 관계", "예약 확정에서 잔여 좌석 확인을 향하는 포함 관계를 표시한다.",
     "항상 필요한 공통 유스케이스 동작을 포함하여 재사용하는 관계는 include이다."),
    ("'물품 구매'는 쿠폰 없이도 완료된다. 이용자가 쿠폰을 입력한 경우에만 '쿠폰 적용' 동작이 정해진 지점에 추가된다.",
     "extend 관계", "쿠폰 적용에서 기본 유스케이스인 물품 구매를 향하는 확장 관계를 표시한다.",
     "기본 유스케이스가 독립적으로 성립하면서 조건에 따라 추가 동작이 끼어드는 관계는 extend이다."),
]

DIAGRAMS = [
    ("개발팀은 상품·창고·재고 클래스의 속성과 연산, 클래스 사이의 연결 및 다중성을 한 도면에서 검토하려 한다.",
     "클래스 다이어그램", "객체 유형들의 정적 구조와 관계를 표현한다.",
     "클래스 다이어그램은 클래스의 속성·연산과 클래스 간 정적 관계를 표현한다."),
    ("오류 발생 직전 시점에 주문 객체 order7과 상품 객체 item2가 어떤 실제 값과 연결을 가졌는지 한 장에 나타내려 한다.",
     "객체 다이어그램", "특정 시점의 인스턴스와 그 연결을 스냅샷으로 표현한다.",
     "객체 다이어그램은 특정 시점에 존재하는 인스턴스의 값과 링크를 보여 준다."),
    ("좌석 예약 요청 후 화면·예약 서비스·좌석 저장소가 주고받는 메시지와 반환 순서를 시간 흐름에 따라 검토하려 한다.",
     "시퀀스 다이어그램", "참여 객체의 생명선 사이에 메시지를 시간 순서대로 표시한다.",
     "시퀀스 다이어그램은 객체 사이의 메시지 교환을 시간 순서 중심으로 표현한다."),
    ("반품 처리에서 검수와 환불 승인 작업을 병렬로 수행한 뒤 둘이 끝나면 환불을 실행하는 업무 흐름을 표현하려 한다.",
     "활동 다이어그램", "동작의 흐름, 분기와 병렬 실행·합류를 표현한다.",
     "활동 다이어그램은 동작 사이의 제어·데이터 흐름과 병렬 처리를 나타내는 데 적합하다."),
    ("대여 기기의 '대기·사용 중·충전 중·고장' 상태와 버튼 입력 또는 배터리 이벤트에 따른 상태 변화를 정리하려 한다.",
     "상태 머신 다이어그램", "객체의 상태와 이벤트·조건에 따른 전이를 표현한다.",
     "상태 머신 다이어그램은 이벤트에 반응하여 객체가 어떤 상태로 이동하는지 표현한다."),
    ("운영팀은 웹 서버·API 서버·DB 서버의 실행 노드에 각각 어떤 프로그램 산출물을 배치하는지 검토하려 한다.",
     "배치 다이어그램", "실행 노드와 그곳에 배치된 산출물의 구성을 표현한다.",
     "배치 다이어그램은 하드웨어·실행 환경 노드와 배치되는 소프트웨어 산출물을 보여 준다."),
    ("대규모 앱의 주문·정산·배송 패키지 사이의 의존 관계를 보고, 기능 묶음 사이의 순환 의존이 있는지 확인하려 한다.",
     "패키지 다이어그램", "모델 요소를 묶은 패키지와 패키지 간 의존을 표현한다.",
     "패키지 다이어그램은 관련 요소를 묶은 패키지의 구조와 패키지 사이의 관계를 나타낸다."),
]

PATTERNS = [
    ("운임 계산기는 거리 요금·정액 요금·정기권 요금 알고리즘 중 하나를 실행 시 선택한다. 계산기 자체를 바꾸지 않고 새 계산 규칙을 추가하려 한다.",
     "전략 패턴", "요금 알고리즘들을 공통 인터페이스의 별도 객체로 만들고 선택한 객체에 계산을 위임한다.",
     "같은 목적의 알고리즘을 각각 캡슐화하여 서로 교체할 수 있게 하는 구조는 전략 패턴이다."),
    ("재고가 입고되면 대기 고객 화면과 발주 화면을 함께 갱신해야 한다. 갱신 대상은 실행 중 등록·해제되며 재고 객체는 구체적인 화면 클래스를 몰라도 된다.",
     "옵저버 패턴", "등록된 관찰자들의 공통 통지 메서드를 재고 변경 시 호출한다.",
     "대상 상태가 바뀔 때 등록된 여러 관찰자에게 알리는 일대다 통지 구조는 옵저버 패턴이다."),
    ("새 앱은 원 단위의 charge(amount)를 호출하지만 기존 장치는 센트 단위의 legacyPay(cents)만 제공한다. 기존 장치 코드는 수정할 수 없다.",
     "어댑터 패턴", "인터페이스와 단위를 변환하는 중간 객체를 두어 기존 장치를 연결한다.",
     "기존 구현의 인터페이스를 호출자가 요구하는 인터페이스로 바꾸어 연결하는 구조는 어댑터 패턴이다."),
    ("회의 시작에는 카메라 검사·마이크 연결·네트워크 준비·녹화 시작이 필요하다. 외부 화면에는 startMeeting 하나만 제공하려 한다.",
     "퍼사드 패턴", "하위 시스템의 여러 호출을 조정하는 단순한 진입 인터페이스를 제공한다.",
     "복잡한 하위 시스템을 사용하기 위한 단순한 상위 인터페이스를 제공하는 구조는 퍼사드 패턴이다."),
    ("기본 문서 출력 객체에 압축과 암호화를 필요한 조합으로 덧붙이고 싶다. 상속 클래스를 모든 조합마다 만들지 않고 같은 출력 인터페이스를 유지한다.",
     "데코레이터 패턴", "기존 출력 객체를 같은 인터페이스의 래퍼로 감싸 기능을 단계적으로 추가한다.",
     "객체를 같은 인터페이스를 유지하는 래퍼로 감싸 책임을 덧붙이는 구조는 데코레이터 패턴이다."),
    ("큰 원격 이미지는 화면에 실제로 보일 때만 내려받고 싶다. 화면 코드는 이미지의 지연 로딩 여부를 모르고 동일한 이미지 인터페이스를 사용해야 한다.",
     "프록시 패턴", "실제 이미지 대신 대리 객체를 두고 접근 시점에 필요한 로딩을 수행한다.",
     "실제 객체에 대한 접근을 대리 객체가 중간에서 제어하는 구조는 프록시 패턴이다."),
    ("그래픽 편집기의 선 하나와 여러 도형의 그룹을 같은 draw 명령으로 다루려 한다. 그룹 안에는 다른 그룹도 들어갈 수 있다.",
     "컴포지트 패턴", "개별 도형과 도형 집합에 같은 인터페이스를 적용하여 트리 형태로 구성한다.",
     "부분 객체와 객체의 집합을 공통 인터페이스로 동일하게 다루는 트리 구조는 컴포지트 패턴이다."),
]

PRINCIPLES = [
    ("정산 클래스가 금액 계산·영수증 디자인·메일 전송을 맡아 서로 다른 세 담당자의 요구로 자주 수정된다. 변경 이유를 분리하려 한다.",
     "단일 책임 원칙", "정산 계산·문서 표현·발송의 책임을 별도 구성요소로 나눈다.",
     "서로 다른 변경 이유가 한 구성요소에 모이지 않도록 책임을 나누는 것은 단일 책임 원칙이다."),
    ("새 배송 업체를 추가할 때마다 안정적으로 사용 중인 배차 코드의 조건문을 고치고 있다. 새 구현을 추가하면서 기존 배차 코드는 유지하려 한다.",
     "개방 폐쇄 원칙", "공통 배송 인터페이스의 새 구현을 추가할 수 있게 확장 지점을 둔다.",
     "기존 코드를 계속 수정하기보다 확장으로 새 동작을 추가할 수 있게 하는 것은 개방 폐쇄 원칙이다."),
    ("파일 저장 인터페이스는 빈 파일도 허용한다. 새 구현체가 빈 파일을 무조건 거절하면 기존 호출자가 같은 계약으로 사용할 수 없게 된다.",
     "리스코프 치환 원칙", "새 구현체도 기존 계약이 허용한 입력을 받아들여 호출자의 기대를 유지한다.",
     "상위 계약에 의존하는 코드가 하위 구현으로 바뀌어도 올바르게 동작해야 한다는 것은 리스코프 치환 원칙이다."),
    ("읽기 전용 통계 화면이 읽기·쓰기·삭제가 모두 있는 큰 저장소 인터페이스에 의존하고 있다. 통계 화면에는 조회 기능만 필요하다.",
     "인터페이스 분리 원칙", "통계 화면에는 조회에 필요한 작은 인터페이스만 제공한다.",
     "사용자가 필요로 하지 않는 연산에 의존하도록 강요하지 않는 것은 인터페이스 분리 원칙이다."),
    ("주문 업무 코드가 특정 문자 업체 SDK를 직접 생성해서 업체 교체 때 업무 코드도 바뀐다. 업무 규칙을 업체 구현과 분리하려 한다.",
     "의존 역전 원칙", "업무 코드는 알림 추상화에 의존하고 구체 업체 구현은 외부에서 연결한다.",
     "상위 업무 규칙과 하위 구현이 추상화에 의존하게 하는 것은 의존 역전 원칙이다."),
    ("휴일 배송 가능 여부를 판단하는 같은 규칙이 결제·예약·관리 화면에 복제되어 한 화면만 수정되는 오류가 반복된다.",
     "중복 지식 제거 원칙(DRY)", "같은 정책을 한곳에서 정의하고 필요한 곳이 그 정의를 사용하게 한다.",
     "같은 지식을 여러 곳에 독립적으로 복제하지 않도록 관리하면 정책 불일치를 줄일 수 있다."),
    ("계좌 객체의 잔액을 외부 코드가 직접 음수로 바꾸는 오류가 있었다. 잔액 변경은 입금·출금 메서드의 검사를 거쳐야 한다.",
     "캡슐화", "내부 잔액을 숨기고 허용된 연산을 통해서만 상태를 변경하도록 한다.",
     "내부 표현을 숨기고 공개된 연산으로 상태의 일관성을 지키는 것은 캡슐화이다."),
]

COHESION = [
    ("좌표 변환 모듈의 모든 연산은 입력 좌표를 검증하고 지정된 좌표계로 바꾸어 결과를 반환한다는 한 기능을 수행한다.",
     "기능적 응집도", "모듈의 요소들이 하나의 명확한 기능을 완성하기 위해 협력한다.",
     "하나의 잘 정의된 기능을 수행하기 위해 요소들이 모여 있으면 기능적 응집도이다."),
    ("기록 처리 모듈은 로그 문장을 토큰으로 나누고, 앞 단계의 토큰 결과를 다음 단계의 구문 분석 입력으로 사용한다.",
     "순차적 응집도", "앞 처리의 출력이 뒤 처리의 입력이 되는 연쇄 관계로 기능이 묶여 있다.",
     "한 처리의 결과가 다음 처리의 입력이 되는 데이터 흐름으로 연결되면 순차적 응집도이다."),
    ("판매 기록 모듈은 같은 주문 데이터 집합에서 지역별 합계와 결제 수단별 합계를 각각 계산한다. 두 계산은 상대의 결과를 입력으로 쓰지 않는다.",
     "교환적 응집도", "별개 기능들이 같은 입력 데이터를 사용한다는 이유로 모여 있다.",
     "서로 다른 기능이 공통 입력이나 출력 데이터를 중심으로 묶인 것은 교환적 응집도이다."),
    ("종료 절차 모듈에는 사용자 알림 후 창 닫기, 이어서 장치 연결 해제가 들어 있다. 서로의 처리 결과를 입력으로 사용하지 않고 정해진 실행 순서 때문에 묶였다.",
     "절차적 응집도", "공유 데이터보다 제어 흐름상의 실행 순서가 묶음의 근거이다.",
     "구성요소가 특정 실행 순서를 따라야 한다는 이유로 묶인 것은 절차적 응집도이다."),
    ("시작 모듈은 화면 색 설정, 임시 폴더 점검, 시계 동기화를 수행한다. 서로 다른 기능이 모두 시작 시점에 필요하다는 이유로 묶였다.",
     "시간적 응집도", "기능의 목적이 아니라 같은 실행 시점이 묶음의 근거이다.",
     "초기화나 종료처럼 같은 시기에 수행된다는 이유로 기능을 모으면 시간적 응집도이다."),
    ("입력 모듈은 플래그 값에 따라 키보드 입력, 파일 입력, 센서 입력 중 하나를 선택한다. 처리 방식은 다르지만 '입력 처리' 범주로 함께 묶였다.",
     "논리적 응집도", "성격이 비슷한 범주의 여러 기능 중 하나를 제어값으로 선택한다.",
     "논리적으로 같은 범주에 속하는 여러 동작을 묶고 선택하여 실행하면 논리적 응집도이다."),
    ("편의를 위해 빈 파일에 환율 계산, 소리 재생, 비밀번호 검사 함수를 모았다. 세 기능에는 공통 목적·데이터·실행 순서가 없다.",
     "우연적 응집도", "관련 없는 기능들이 별다른 설계 근거 없이 함께 놓여 있다.",
     "기능 사이에 의미 있는 관련성이 없이 임의로 묶여 있으면 우연적 응집도이다."),
]

COUPLING = [
    ("할인 모듈이 주문 모듈의 비공개 변수 저장 위치를 직접 알아내어 그 값을 수정한다.",
     "내용 결합도", "한 모듈이 다른 모듈의 내부 구현에 직접 관여한다.",
     "다른 모듈의 내부 데이터나 처리 내용에 직접 접근하면 내용 결합도가 발생한다."),
    ("결제 모듈과 환불 모듈이 같은 전역 거래 목록을 직접 읽고 수정한다. 어느 쪽의 수정도 공유 상태를 통해 다른 쪽에 영향을 준다.",
     "공통 결합도", "두 모듈이 전역으로 공유하는 데이터에 의존한다.",
     "여러 모듈이 공통 전역 데이터 영역을 사용하여 연결되면 공통 결합도이다."),
    ("두 독립 모듈은 외부 장비가 정한 파일의 열 순서와 단위에 맞춰 동작해야 한다. 외부 형식 변경 시 두 모듈 모두 수정해야 한다.",
     "외부 결합도", "외부에서 정해진 데이터 형식이 두 모듈을 함께 제약한다.",
     "외부 장치·프로토콜·파일 형식 같은 외부 조건에 공동 의존하는 경우 외부 결합도가 나타난다."),
    ("보고서 호출자가 '요약이면 0, 상세면 1'이라는 플래그를 넘겨 보고서 모듈 내부의 실행 분기를 선택한다.",
     "제어 결합도", "호출자가 전달한 제어값이 피호출 모듈의 처리 흐름을 결정한다.",
     "다른 모듈의 내부 동작을 선택하거나 제어할 목적으로 제어 정보를 넘기면 제어 결합도이다."),
    ("우편 요금 계산기는 무게와 국가 코드만 쓰지만 호출자는 이름·전화·주소·쿠폰까지 포함한 전체 주문 구조체를 전달한다.",
     "스탬프 결합도", "필요한 일부 값보다 큰 데이터 구조 전체를 인터페이스로 전달한다.",
     "구조화된 데이터 전체를 전달하면서 피호출 모듈이 그 일부만 사용하는 경우 스탬프 결합도가 나타난다."),
    ("시간당 요금 계산기는 필요한 이용 시간과 시간당 금액 두 숫자만 인자로 받고 계산한 금액을 반환한다. 공유 변수나 제어 플래그는 없다.",
     "자료 결합도", "모듈 사이에 필요한 개별 데이터 값만 전달한다.",
     "기능 수행에 필요한 데이터만 매개변수로 주고받는 경우 자료 결합도이다."),
    ("거리 계산기는 출발점·도착점의 네 좌표 값만 전달받아 거리를 돌려준다. 호출자의 객체나 전역 상태에는 접근하지 않는다.",
     "자료 결합도", "좌표 계산에 필요한 값으로만 모듈의 경계를 연결한다.",
     "필요한 개별 데이터만 넘기고 상대 내부 상태에 의존하지 않는 인터페이스는 자료 결합의 사례이다."),
]

UI = [
    ("파일 전송에 시간이 걸려 이용자가 버튼을 여러 번 누른다. 화면에 현재 진행률과 처리 중 상태가 보이지 않는다.",
     "시스템 상태 피드백", "전송 중 상태와 완료·실패 결과를 실제 처리 상태에 맞게 표시한다.",
     "사용자에게 현재 작업 상태를 보여 주면 요청이 진행 중인지 알 수 있어 불필요한 반복 조작을 줄일 수 있다."),
    ("계좌번호에 문자를 입력할 수 있고 송금 직전에야 오류가 나온다. 입력 과정에서 잘못된 형식을 빨리 발견하도록 개선하려 한다.",
     "오류 예방", "입력 가능한 형식을 안내하고 잘못된 형식을 송금 실행 전에 확인한다.",
     "잘못된 입력이 큰 작업으로 이어지기 전에 제약과 검사를 제공하는 것은 오류 예방이다."),
    ("같은 삭제 동작이 어떤 화면에서는 휴지통, 다른 화면에서는 돋보기 아이콘으로 표시되어 사용자가 혼동한다.",
     "일관성", "같은 기능에는 같은 의미의 이름과 아이콘을 사용한다.",
     "같은 기능의 표현과 동작을 화면 사이에서 일관되게 유지하면 사용자가 이미 배운 규칙을 재사용할 수 있다."),
    ("사진 정리 화면에서 잘못 삭제한 항목을 잠시 되돌릴 수 있게 하여 이용자가 실수에서 쉽게 회복하도록 하려 한다.",
     "사용자 통제와 복구", "삭제 직후 되돌리기를 제공하여 사용자가 동작을 취소할 수 있게 한다.",
     "실행 취소와 되돌리기는 사용자가 의도하지 않은 행동에서 복구할 수 있도록 통제권을 제공한다."),
    ("상품 검색 화면은 분류 코드를 외워 입력해야 한다. 이용자가 코드표를 기억하지 않아도 분류를 고르게 바꾸려 한다.",
     "기억보다 인식", "이름이 표시된 분류 목록을 제공하여 보면서 선택하게 한다.",
     "선택지를 눈에 보이게 제시하면 정보를 기억해서 회상해야 하는 부담을 줄일 수 있다."),
    ("재고 부족 상태를 빨간색만으로 표시해 색 구별이 어려운 이용자가 상태를 구분하지 못한다.",
     "접근성", "색뿐 아니라 상태 텍스트와 구별되는 표시를 함께 제공한다.",
     "정보를 색 하나에만 의존하지 않게 표현하면 다양한 시각 특성의 이용자가 내용을 이해할 수 있다."),
    ("간단한 사진 편집을 원하는 이용자도 수십 개의 고급 보정 옵션을 처음부터 모두 보게 되어 기본 작업을 찾기 어렵다.",
     "점진적 공개", "기본 작업을 먼저 보여 주고 고급 옵션은 필요할 때 펼치게 한다.",
     "필요한 시점에 추가 정보를 공개하면 처음 화면의 복잡성을 줄이면서 고급 기능에 접근할 수 있다."),
]

API = [
    ("기존 JSON 클라이언트는 모르는 필드를 무시한다. 서버는 기존 id와 name의 이름·자료형·의미를 유지하며 선택 필드 color만 추가한다.",
     "추가 필드에 대한 하위 호환 변경", "주어진 클라이언트 처리 조건에서는 기존 필드 계약을 유지한 확장이 가능하다.",
     "모르는 필드를 무시하는 클라이언트라면 기존 필드를 유지한 선택 정보 추가로 기존 처리를 보존할 수 있다."),
    ("금액 API는 정수 원 단위를 반환해 왔다. 같은 필드에 이제 문자열 센트 값을 넣으면서 이전 버전이라고 계속 표시하려 한다.",
     "자료형·단위 계약 변경", "필드 이름이 같아도 자료형과 의미가 바뀌므로 기존 사용자를 위한 버전 분리가 필요하다.",
     "인터페이스의 계약에는 필드 이름뿐 아니라 자료형과 단위·의미도 포함된다."),
    ("재고 API의 응답 계약은 수량이 항상 0 이상의 정수라는 것이다. 새 구현이 재고 없음의 의미로 null을 반환하려 한다.",
     "반환값 사후조건 위반", "기존에 약속한 값 범위를 유지하거나 변경된 계약을 별도로 제공해야 한다.",
     "항상 정수라고 보장한 응답에 null을 반환하면 그 보장을 전제로 작성한 호출자를 깨뜨릴 수 있다."),
    ("여러 번 도착할 수 있는 결제 요청에 클라이언트가 요청 식별자를 붙인다. 서버는 같은 식별자의 재요청에 이미 처리한 결과를 돌려주고 이중 결제하지 않는다.",
     "중복 요청의 멱등 처리", "같은 요청 식별자로 재시도해도 업무 효과가 한 번만 발생하도록 관리한다.",
     "같은 요청을 반복해도 의도한 상태 변화가 추가로 발생하지 않도록 하는 처리는 재시도의 중복 효과를 줄인다."),
    ("상품 수정 시 클라이언트가 읽었던 버전 번호를 보낸다. 서버는 현재 버전과 같을 때만 수정하고 다르면 충돌을 반환한다.",
     "낙관적 동시성 제어", "읽은 이후 다른 수정이 있었는지 버전 비교로 확인한다.",
     "변경 시점에 버전 등으로 충돌을 검증하는 방식은 긴 잠금 없이 덮어쓰기 손실을 방지하는 낙관적 접근이다."),
    ("목록 API는 한 번에 최대 50건과 다음 페이지 토큰을 반환한다. 전체 자료가 더 많더라도 첫 응답만으로 전체 목록이라고 판단해서는 안 된다.",
     "페이지네이션 계약", "추가 자료가 필요하면 다음 토큰을 사용하여 후속 페이지를 요청한다.",
     "페이지네이션 응답은 전체 집합의 일부일 수 있으므로 후속 페이지 존재 여부를 계약에 따라 확인해야 한다."),
    ("개발자는 사용자가 보낸 주문 번호만으로 주문 상세를 반환하려 했다. 설계 검토에서 요청 사용자에게 해당 주문을 볼 권한이 있는지도 확인하도록 했다.",
     "객체별 접근 권한 검사", "입력된 식별자를 찾는 것과 별개로 요청자의 해당 자료 접근 권한을 검증한다.",
     "유효한 식별자를 안다는 사실만으로 그 객체를 열람할 권한이 보장되지는 않는다."),
]

ARCHITECTURES = [
    ("화면은 업무 서비스를 호출하고 업무 서비스는 저장소를 호출한다. 저장소가 화면 코드를 직접 호출하지 않도록 의존 방향을 제한한다.",
     "계층형 아키텍처", "책임 수준에 따라 계층을 나누고 정해진 방향으로 서비스를 사용한다.",
     "기능을 책임 수준의 계층으로 나누고 계층 사이의 사용 관계를 정하는 방식은 계층형 구조이다."),
    ("주문 완료 사실을 발행하면 적립·배송·알림 서비스가 각자 구독해 반응한다. 주문 서비스는 각 구독자의 상세 구현을 몰라도 된다.",
     "이벤트 기반 아키텍처", "발행된 사건을 관심 있는 구성요소들이 구독하여 처리한다.",
     "사건의 발생을 전달하고 여러 소비자가 이에 반응하는 방식은 이벤트 기반 구조이다."),
    ("음성 자료는 잡음 제거, 구간 분리, 특징 추출 단계를 거친다. 각 단계의 출력이 다음 단계의 입력이 되며 단계별 교체가 가능하다.",
     "파이프·필터 아키텍처", "독립적인 변환 단계들을 데이터 흐름으로 연결한다.",
     "필터가 데이터를 변환하고 파이프가 결과를 다음 필터로 전달하는 구조는 연속적인 변환 작업에 적합하다."),
    ("여러 분석 도구가 중앙의 공통 설계 데이터 저장소를 읽고 갱신한다. 도구 사이의 직접 교환보다 공통 데이터 모델이 통합의 중심이다.",
     "저장소 중심 아키텍처", "공유 저장소를 중심으로 여러 도구가 데이터를 교환한다.",
     "공통 저장소가 구성요소 사이의 데이터 통합 지점이 되는 구조는 저장소 중심 아키텍처이다."),
    ("여러 단말이 파일 보관 서비스를 요청하고 중앙 파일 서버가 요청을 받아 권한 확인과 파일 제공을 수행한다.",
     "클라이언트·서버 아키텍처", "서비스 요청자와 서비스 제공자의 역할을 나누어 통신한다.",
     "클라이언트가 서비스를 요청하고 서버가 이를 제공하도록 역할을 분리하는 구조이다."),
    ("편집기의 핵심 기능은 작게 유지하고 언어 지원·테마·분석 기능을 독립 플러그인으로 추가하거나 제거한다.",
     "마이크로커널 아키텍처", "작은 핵심 시스템과 확장 플러그인을 분리한다.",
     "안정적인 핵심과 교체 가능한 확장 기능을 나누는 구조는 마이크로커널 방식의 특징이다."),
    ("분산 환경의 호출자는 서비스의 실제 위치를 몰라도 중개자에게 요청한다. 중개자가 서비스를 찾아 요청과 응답을 연결한다.",
     "브로커 아키텍처", "중개자가 요청자와 서비스 제공자의 위치·통신 연결을 조정한다.",
     "분산 구성요소 사이의 연결과 서비스 요청을 중개자가 조정하는 구조는 브로커 방식이다."),
]

TEST_TYPES = [
    ("쿠폰 계산을 수정한 뒤 기존 배송비·반품 기능의 자동 테스트를 다시 실행하여 변경 때문에 기존 기능이 깨졌는지 확인한다.",
     "회귀 테스트", "변경 전 정상 동작하던 기능이 변경 후에도 유지되는지 검증한다.",
     "수정의 영향으로 기존 동작에 문제가 생겼는지를 확인하는 것이 회귀 테스트의 목적이다."),
    ("새 빌드를 받은 팀은 로그인 화면 진입·대표 주문 한 건처럼 핵심 흐름 몇 개부터 실행해 상세 시험을 시작할 수준인지 확인한다.",
     "스모크 테스트", "기본 기능의 큰 실패를 빠르게 찾는 얕고 넓은 검사를 먼저 수행한다.",
     "빌드가 기본적인 시험을 계속할 수 있는 상태인지 빠르게 확인하는 활동은 스모크 테스트이다."),
    ("배송비 함수만 검증하기 위해 외부 요금 서버를 고정 응답의 대역으로 교체하고 함수의 입력·반환값을 검사한다.",
     "단위 테스트", "대상의 작은 단위를 외부 의존성과 분리해 검사한다.",
     "작은 기능 단위의 동작을 독립적으로 검증하면 실패 원인을 좁혀 확인할 수 있다."),
    ("실제 주문 서비스와 실제 재고 서비스를 연결한 뒤 요청 형식, 수량 감소, 실패 시 응답 전달이 약속대로 이루어지는지 검사한다.",
     "통합 테스트", "연결된 구성요소 사이의 인터페이스와 상호작용을 검사한다.",
     "여러 구성요소를 결합했을 때 생기는 데이터 전달·호출 문제를 확인하는 것이 통합 테스트이다."),
    ("서버에 동시에 500명의 사용자가 요청하는 조건을 만들어 응답 시간과 처리량이 목표 수준을 만족하는지 측정한다.",
     "부하 테스트", "정해진 사용 부하 아래에서 시스템의 성능을 측정한다.",
     "예상되는 부하 수준을 재현하고 응답 시간·처리량 등을 측정하는 활동은 부하 테스트이다."),
    ("테스트의 결함 검출력을 평가하려고 비교 연산자를 의도적으로 바꾼 코드 변형을 만들고 기존 테스트가 실패하는지 확인한다.",
     "변이 테스트", "의도적으로 만든 작은 코드 결함을 테스트가 검출하는지 평가한다.",
     "코드에 작은 변이를 도입하고 테스트가 이를 발견하는지 살펴보는 방식은 변이 테스트이다."),
    ("정렬 함수에 여러 입력을 자동 생성해 결과가 오름차순이며 입력의 각 값과 개수가 그대로 보존되는지 검사한다.",
     "속성 기반 테스트", "개별 예시의 결과뿐 아니라 여러 입력에서 성립해야 하는 성질을 검증한다.",
     "다양한 생성 입력에 대해 일반적인 불변 성질을 검사하는 방식은 속성 기반 테스트이다."),
]


def _set_text(values):
    return "{" + ", ".join(sorted(values)) + "}"


def _arr(values):
    return "[" + ", ".join(map(str, values)) + "]"


def _walk_tree(values, order):
    root = None
    for value in values:
        if root is None:
            root = [value, None, None]
            continue
        node = root
        while True:
            side = 1 if value < node[0] else 2
            if node[side] is None:
                node[side] = [value, None, None]
                break
            node = node[side]
    def walk(node):
        if node is None:
            return []
        left, right = walk(node[1]), walk(node[2])
        return {"pre": [node[0]] + left + right,
                "in": left + [node[0]] + right,
                "post": left + right + [node[0]]}[order]
    return walk(root)


def _design(r):
    qs = [_cat(0, 1, r, "요구사항의 종류", REQUIREMENTS)]
    count, limit, percentile = 200 + 20*r, 700 + 25*r, [90, 95, 80][r % 3]
    required = (count * percentile + 99) // 100
    qs.append(_num(0, 2, "정량적 인수 기준",
        f"검색 성능의 인수 조건은 전체 요청 중 {percentile}% 이상이 {limit}ms 이하에 응답하는 것이다. 같은 시험 환경에서 요청 {count}건을 측정했다. 응답 시간이 기준 이하인 요청이 최소 몇 건이어야 통과하는가?",
        required, f"전체 {count}건의 {percentile}%는 {count}×{percentile}/100={required}건입니다. '이상' 조건이므로 기준 시간 이하의 응답이 {required}건 이상이면 통과하며 기준과 같은 시간도 포함합니다.",
        "건", [required-1, required+1, count, count-required]))
    names = [f"T{r+1}-{i}" for i in range(1, 6)]
    links = {"요청 검증": {names[0], names[1]}, "요금 계산": {names[1], names[2]},
             "예약 저장": {names[2], names[3]}, "알림 발송": {names[3], names[4]}}
    modules = list(links)
    chosen = [modules[r % 4], modules[(r + 1 + r//4) % 4]]
    chosen = list(dict.fromkeys(chosen))
    tests = set().union(*(links[m] for m in chosen))
    table = "\n".join(f"{k}: {_set_text(v)}" for k,v in links.items())
    qs.append(_q(0, 3, "요구사항 추적과 영향 범위",
        f"요구사항 R{r+1}의 변경으로 {'·'.join(chosen)} 모듈을 수정한다. 다음은 모듈과 직접 연결된 테스트의 추적표이다. 중복을 제외하고 반드시 재검토해야 할 테스트의 합집합은?\n{table}",
        _set_text(tests), [_set_text(set(names)-tests), _set_text({names[0]}), _set_text({names[4]}), _set_text(names), _set_text({names[0], names[4]})],
        f"수정 대상 모듈에 연결된 테스트들을 모두 합하고 중복 항목을 한 번만 셉니다. 이 표에서 그 합집합은 {_set_text(tests)}이며, 공통 테스트도 제외하지 않습니다."))
    qs.extend([_cat(0, 4, r, "UML 관계", RELATIONS), _cat(0, 5, r, "UML 다이어그램 선택", DIAGRAMS),
               _cat(0, 6, r, "설계 패턴", PATTERNS), _cat(0, 7, r, "객체지향 설계 원칙", PRINCIPLES),
               _cat(0, 8, r, "응집도", COHESION), _cat(0, 9, r, "결합도", COUPLING),
               _cat(0, 10, r, "사용자 인터페이스 설계", UI)])
    member = r % 2 == 0
    fee = 12000 + 500*r
    threshold = 14000 + 1500*(r % 5)
    coupon = r % 3 == 0
    if coupon:
        result = "쿠폰 적용: 3,000원 할인"
        why = "우선순위가 가장 높은 쿠폰 규칙이 먼저 충족됩니다."
    elif member and fee >= threshold:
        result = "회원 조건 적용: 2,000원 할인"
        why = "쿠폰은 없지만 회원이며 기준 금액 이상이므로 두 번째 규칙이 적용됩니다."
    elif member:
        result = "회원 기본 할인: 500원 할인"
        why = "쿠폰과 기준 금액 규칙은 충족하지 않지만 회원 조건은 충족됩니다."
    else:
        result = "할인 없음"
        why = "쿠폰이 없고 회원도 아니므로 앞선 세 규칙이 충족되지 않습니다."
    qs.append(_q(0, 11, "의사결정 규칙의 우선순위",
        f"할인 규칙은 위에서부터 처음 만족한 하나만 적용한다.\n① 쿠폰이 있으면 3,000원 할인\n② 회원이고 주문 금액이 {threshold:,}원 이상이면 2,000원 할인\n③ 회원이면 500원 할인\n④ 그 밖에는 할인 없음\n주문 금액 {fee:,}원, 회원 {'해당' if member else '아님'}, 쿠폰 {'있음' if coupon else '없음'}일 때 결과는?",
        result, ["쿠폰 적용: 3,000원 할인", "회원 조건 적용: 2,000원 할인", "회원 기본 할인: 500원 할인", "할인 없음"],
        f"규칙은 중복해서 합산하지 않고 처음 충족하는 하나만 선택합니다. {why} 따라서 결과는 '{result}'입니다."))
    transitions = {("대기", "결제"): "예약", ("예약", "입장"): "이용", ("예약", "취소"): "대기", ("이용", "종료"): "대기"}
    seqs = [
        ["결제", "입장", "종료", "결제"], ["입장", "결제", "취소", "종료"],
        ["결제", "결제", "입장", "취소"], ["결제", "입장", "종료", "취소"],
        ["결제", "취소", "결제", "입장"], ["종료", "결제", "입장", "종료"],
        ["취소", "입장", "결제", "취소"]]
    sequence = seqs[r % 7] + (["결제", "입장"] if r // 7 == 1 else ["종료", "취소", "결제"] if r // 7 == 2 else [])
    state, ignored = "대기", 0
    for event in sequence:
        new = transitions.get((state, event))
        if new is None:
            ignored += 1
        else:
            state = new
    result = f"최종 상태 {state}, 무시된 이벤트 {ignored}개"
    qs.append(_q(0, 12, "상태 전이 추적",
        "예약기는 대기 상태에서 시작한다. 전이표에 없는 이벤트는 무시하며 상태를 바꾸지 않는다.\n대기 + 결제 → 예약\n예약 + 입장 → 이용\n예약 + 취소 → 대기\n이용 + 종료 → 대기\n이벤트가 '" + " → ".join(sequence) + "' 순서로 들어왔다. 최종 상태와 무시된 이벤트 수는?",
        result, [f"최종 상태 {s}, 무시된 이벤트 {n}개" for s,n in [(state, ignored+1), ("이용" if state != "이용" else "예약", ignored), ("대기" if state != "대기" else "예약", ignored+1), (state, 0)]],
        f"각 이벤트는 그때의 현재 상태와 전이표를 대조하여 처리합니다. 주어진 순서를 모두 적용하면 {state} 상태가 되고, 전이표에 없는 이벤트 {ignored}개는 상태를 바꾸지 않습니다."))
    qs.append(_cat(0, 13, r, "API 계약 설계", API))
    stores, lo, hi = 3 + r, 2 + r%3, 5 + r%4
    result = stores * hi if r % 2 else stores * lo
    extremum = "최대" if r % 2 else "최소"
    qs.append(_num(0, 14, "다중성과 개수 제약",
        f"모델에서 지점 하나는 직원 {lo}~{hi}명과 연결되어야 한다. 직원은 정확히 한 지점에만 속하고 지점에 속하지 않은 직원은 없다. 지점이 {stores}개라면 전체 직원은 {extremum} 몇 명인가?",
        result, f"직원이 지점 간에 공유되지 않으므로 각 지점의 인원을 합하면 전체 인원이 됩니다. {extremum} 인원은 {stores}개 지점에 지점당 {hi if r%2 else lo}명을 배치한 {result}명입니다.",
        "명", [stores*(lo if r%2 else hi), result+stores, abs(result-stores), result+1]))
    qs.append(_cat(0, 15, r, "소프트웨어 아키텍처", ARCHITECTURES))
    simple, middle, hard = 2+r%5, 3+r%4, 1+r//4
    weights = [2+(r%3), 5+(r%2), 9+(r%4)]
    total = sum(a*b for a,b in zip([simple,middle,hard],weights))
    qs.append(_num(0, 16, "명시된 가중치에 따른 기능 규모 산정",
        f"팀은 표준 기능점수와 별개의 내부 추정 규칙으로 단순 기능 {weights[0]}점, 보통 기능 {weights[1]}점, 복잡 기능 {weights[2]}점을 부여한다. 중복 없이 단순 {simple}개, 보통 {middle}개, 복잡 {hard}개라면 합계는?",
        total, f"이 문제에서는 제시된 내부 가중치만 사용합니다. {simple}×{weights[0]}+{middle}×{weights[1]}+{hard}×{weights[2]}={total}점이며, 기능 개수만 더한 값과는 다릅니다.",
        "점", [simple+middle+hard, total+weights[0], total-weights[1], total+weights[2]]))
    graph = {"화면": {"주문", "검색"}, "주문": {"재고", "요금"}, "검색": {"재고"}, "재고": {"저장소"}, "요금": {"정책"}, "정책": set(), "저장소": set()}
    if r // 7 == 1:
        graph["검색"].add("정책")
    elif r // 7 == 2:
        graph["재고"].add("정책")
    target = list(graph)[r%7]
    affected = {target}
    while True:
        update = {key for key, deps in graph.items() if deps & affected}
        if update <= affected:
            break
        affected |= update
    impacted = affected - {target}
    edge_text = ", ".join(f"{a}→{b}" for a in graph for b in sorted(graph[a]))
    qs.append(_q(0, 17, "의존 그래프의 변경 영향",
        f"화살표 A→B는 A가 B를 사용한다는 뜻이다. B의 계약이 바뀌면 B를 직접 또는 간접 사용하는 모듈을 재검토한다. 의존 관계는 다음뿐이다.\n{edge_text}\n'{target}'의 계약 변경 시 변경 대상 자신을 제외한 재검토 모듈의 전체 집합은?",
        _set_text(impacted), [_set_text(graph[target]), _set_text(affected), _set_text(set(graph)-affected), _set_text({"화면", "검색"}), _set_text(set(graph)-{target})],
        f"화살표를 거꾸로 따라가면 변경 대상에 의존하는 사용자들을 찾을 수 있습니다. '{target}' 자신을 제외하고 이 규칙을 반복 적용한 집합은 {_set_text(impacted)}입니다."))
    a, b, c, d = 1+r, 18+r, 4+2*r, 25+2*r
    low, high = max(a,c), min(b,d)
    if low > high:
        result = "공통으로 허용되는 정수가 없다"
    else:
        result = f"{low} 이상 {high} 이하"
    options = [f"{min(a,c)} 이상 {max(b,d)} 이하", f"{a} 이상 {b} 이하", f"{c} 이상 {d} 이하", f"{low+1} 이상 {high} 이하", "공통으로 허용되는 정수가 없다"]
    qs.append(_q(0, 18, "인터페이스 입력 계약의 교집합",
        f"입력값을 바꾸지 않고 검증 모듈 A 다음에 처리 모듈 B로 전달한다. A는 정수 {a}~{b}, B는 정수 {c}~{d}를 양 끝값 포함하여 허용한다. 두 모듈을 모두 통과할 수 있는 입력의 전체 범위는?",
        result, options,
        f"두 모듈을 모두 통과하려면 두 허용 구간의 교집합에 속해야 합니다. 하한은 {low}, 상한은 {high}이므로 " + (f"공통 범위는 {result}입니다." if low <= high else "하한이 상한보다 커 공통 정수 입력이 없습니다.")))
    pre, p, q, after = 10+r*2, 25+r*3, 48+r, 7+r%5
    total = pre + max(p,q) + after
    qs.append(_num(0, 19, "병렬 호출의 응답 시간",
        f"화면 응답은 요청 검증 {pre}ms 후 두 독립 조회({p}ms, {q}ms)를 동시에 시작한다. 둘 다 완료되면 결과 조립에 {after}ms가 걸린다. 통신·스케줄링 추가 비용이 없을 때 전체 응답 시간은?",
        total, f"독립 조회는 동시에 시작하므로 둘이 끝날 때까지 걸리는 시간은 합이 아니라 max({p}, {q})={max(p,q)}ms입니다. 앞뒤 직렬 단계까지 더하면 {pre}+{max(p,q)}+{after}={total}ms입니다.",
        "ms", [pre+p+q+after, pre+min(p,q)+after, max(p,q), total+pre]))
    target_ms = 70+5*r
    stages = [10+r, 20+2*r, 15+r]
    margin = target_ms - sum(stages)
    qs.append(_num(0, 20, "응답 시간 예산 설계",
        f"직렬 처리로 구성된 API의 목표 응답 시간은 {target_ms}ms 이하이다. 고정 단계가 인증 {stages[0]}ms, 조회 {stages[1]}ms, 직렬화 {stages[2]}ms이며 나머지는 새 계산 단계에 배정한다. 다른 비용이 없을 때 새 단계에 허용되는 최대 시간은?",
        margin, f"직렬 단계의 시간은 서로 더해집니다. 기존 단계 합 {sum(stages)}ms를 전체 예산 {target_ms}ms에서 빼면 새 계산 단계에는 최대 {margin}ms를 배정할 수 있습니다.",
        "ms", [target_ms, sum(stages), margin+1, margin+stages[0]]))
    return qs


def _development(r):
    qs = []
    lo, hi = 3+r, 15+2*r
    exact = _arr([lo-1, lo, hi, hi+1])
    qs.append(_q(1, 1, "경계값 분석",
        f"정수로 입력하는 주문 수량은 {lo} 이상 {hi} 이하만 허용한다. 두 경계값과 각 경계 바로 바깥값을 모두 검사하는 네 값의 집합은?",
        exact, [_arr([lo,lo+1,hi-1,hi]), _arr([lo-2,lo+2,hi-2,hi+2]), _arr([lo+1,lo+2,hi-2,hi-1])],
        f"허용 경계는 {lo}와 {hi}이고 바로 바깥 정수는 {lo-1}과 {hi+1}입니다. 따라서 {exact}를 검사하면 양 끝의 포함 여부와 바로 바깥의 거부 여부를 확인할 수 있습니다."))
    upper, lower = 40+5*r, 5+r
    reps = [lower-3, (lower+upper)//2, upper+4]
    qs.append(_q(1, 2, "동치 클래스의 대표값",
        f"정수 쿠폰 금액을 세 구간으로 분할한다. {lower} 미만은 거부, {lower}~{upper}는 승인, {upper} 초과는 거부한다. 세 동치 클래스에서 각각 한 대표값을 고른 것은?",
        _arr(reps), [_arr([lower,lower+1,upper]), _arr([lower-3,lower-2,lower-1]), _arr([upper+1,upper+2,upper+3])],
        f"{reps[0]}은 하한 미만, {reps[1]}은 허용 구간, {reps[2]}는 상한 초과를 대표합니다. 세 구간을 모두 포함해야 하며 같은 구간의 값 세 개로는 다른 구간의 처리를 확인할 수 없습니다."))
    threshold = 10+2*r
    high_even = threshold+2
    low_odd = threshold-1
    qs.append(_q(1, 3, "분기 커버리지",
        f"각 테스트에서 x를 한 번 입력한다. 다음 두 if문의 참·거짓 분기를 모두 실행하는 최소 테스트 집합은?\nif x >= {threshold}: A()\nelse: B()\nif x % 2 == 0: C()\nelse: D()",
        _arr([high_even,low_odd]), [_arr([high_even]), _arr([high_even,high_even+2]), _arr([low_odd,low_odd-2])],
        f"{high_even}은 두 조건 모두 참이므로 A와 C를 실행하고, {low_odd}는 두 조건 모두 거짓이므로 B와 D를 실행합니다. 한 테스트로는 하나의 if문의 양쪽 분기를 모두 실행할 수 없으므로 두 테스트가 최소입니다."))
    subsets = [[(1,1)],[(0,0)],[(1,0)],[(0,1)],[(1,1),(0,0)],[(1,1),(1,0)],[(1,0),(0,1)]]
    pairs = subsets[r%7]
    a, b = 18+r, 100+10*r
    observed = {bool(x and y) for x,y in pairs}
    percent = len(observed)*50
    table = ", ".join(f"(나이 {a if x else a-1}, 잔액 {b if y else b-1})" for x,y in pairs)
    qs.append(_num(1, 4, "결정 결과 커버리지",
        f"판정은 '나이 >= {a} AND 잔액 >= {b}'이다. 다음 입력만 실행했다: {table}. 전체 결정 결과는 참·거짓 두 종류이며, 조건별 평가나 단락 평가는 세지 않는다. 결정 결과 커버리지는?",
        percent, f"실행된 전체 결정 결과는 {'참과 거짓' if percent==100 else '참' if True in observed else '거짓'}입니다. 가능한 두 결과 중 {len(observed)}개를 실행했으므로 {len(observed)}/2×100={percent}%입니다.",
        "%", [0,25,50,75,100]))
    a,b,c,d = [4+5*r+i for i in [0,2,5,9]]
    stack=[]
    ops=[("push",a),("push",b),("pop",None),("push",c),("push",d),("pop",None),("pop",None)]
    removed=[]
    for op,value in ops:
        if op == "push": stack.append(value)
        else: removed.append(stack.pop())
    qs.append(_num(1, 5, "스택 연산",
        f"빈 LIFO 스택에 push({a}), push({b}), pop(), push({c}), push({d}), pop(), pop()을 순서대로 수행한다. 마지막 pop의 반환값은?",
        removed[-1], f"첫 pop은 {b}, 그다음 pop은 가장 나중에 넣은 {d}를 제거합니다. 마지막 pop에서는 남아 있는 맨 위 값 {c}가 반환되며 스택에는 {a}가 남습니다.",
        alternatives=[a,b,d,0]))
    queue=[]
    removed=[]
    for op,value in [("put",a),("put",b),("get",None),("put",c),("put",d),("get",None)]:
        if op=="put": queue.append(value)
        else: removed.append(queue.pop(0))
    qs.append(_num(1, 6, "큐 연산",
        f"빈 FIFO 큐에 enqueue({a}), enqueue({b}), dequeue(), enqueue({c}), enqueue({d}), dequeue()를 순서대로 수행한다. 마지막 dequeue의 반환값은?",
        removed[-1], f"먼저 들어간 {a}가 첫 dequeue에서 제거됩니다. {c}와 {d}는 기존 {b} 뒤에 추가되므로 마지막 dequeue는 {b}를 반환합니다.",
        alternatives=[a,c,d,0]))
    patterns = [[3,1,5,0,2,4,6],[4,2,6,1,3,0,5],[2,0,5,1,4,6,3],[5,3,6,1,4,0,2],[1,0,4,2,6,3,5],[3,0,6,2,4,1,5],[4,1,5,0,3,6,2]]
    values=[10+10*r+x*3 for x in patterns[r%7]]
    for n,order,caption in [(7,"in","왼쪽 → 현재 → 오른쪽(중위)"),(8,"pre","현재 → 왼쪽 → 오른쪽(전위)"),(9,"post","왼쪽 → 오른쪽 → 현재(후위)")]:
        local = values if n==7 else list(reversed(values)) if n==8 else values[2:]+values[:2]
        result = _walk_tree(local,order)
        others = [_walk_tree(local,o) for o in ["in","pre","post"] if o!=order]+[list(reversed(result)),local,sorted(local,reverse=True)]
        qs.append(_q(1,n,"이진 탐색 트리 순회",
            f"중복이 없는 빈 이진 탐색 트리에 {_arr(local)} 순서로 값을 삽입한다. 작은 값은 왼쪽, 큰 값은 오른쪽에 둔다. {caption} 순회 결과는?",
            _arr(result), [_arr(x) for x in others],
            f"각 값을 삽입 순서대로 비교하여 트리를 만든 다음 {caption} 순서를 각 하위 트리에도 적용합니다. 방문 순서는 {_arr(result)}입니다. 삽입 순서가 순회 결과와 항상 같은 것은 아닙니다."))
    size=7+r
    array=[3+2*r+5*i for i in range(size)]
    target_index=(3*r+5)%size
    target=array[target_index]
    low,high=0,size-1
    comparisons=[]
    while low<=high:
        mid=(low+high)//2
        comparisons.append(array[mid])
        if array[mid]==target: break
        if array[mid]<target: low=mid+1
        else: high=mid-1
    result=_arr(comparisons)
    qs.append(_q(1,10,"이진 탐색의 비교 순서",
        f"오름차순 배열 {_arr(array)}에서 {target}을 이진 탐색한다. 인덱스는 0부터, mid=floor((low+high)/2)이며 비교 후 중간 원소를 탐색 범위에서 제외한다. 가운데 원소와 대조하는 값의 순서는?",
        result, [_arr(array[:target_index+1]), _arr(list(reversed(comparisons))), _arr(comparisons+[target]), _arr([target]), _arr([array[0],target])],
        f"매 단계에서 현재 low와 high의 가운데 인덱스를 구하고 찾는 값이 있는 절반만 남깁니다. 실제 가운데 값은 {result} 순서이며 마지막 {target}에서 탐색을 마칩니다."))
    seeds=[[5,2,6,1,4,3],[3,6,1,5,2,4],[6,4,2,5,1,3],[2,5,3,6,4,1],[4,1,6,3,5,2],[6,2,4,1,3,5],[5,3,1,4,2,6]]
    raw=[x*3+7*r for x in seeds[r%7]]
    for num,sortname,passes in [(11,"삽입",2+r%2),(12,"버블",1+r%2),(13,"선택",2+r%2)]:
        work=raw.copy()
        if sortname=="삽입":
            for index in range(1,passes+1):
                key=work[index]
                j=index-1
                while j>=0 and work[j]>key:
                    work[j+1]=work[j]; j-=1
                work[j+1]=key
            rule=f"인덱스 1부터 {passes}까지의 원소를 차례로 이미 정렬된 왼쪽 구간에 삽입한다"
            detail=f"처음 {passes+1}개 원소가 정렬되고 뒤쪽의 아직 처리하지 않은 원소는 그대로 남습니다."
        elif sortname=="버블":
            for p in range(passes):
                for j in range(len(work)-1-p):
                    if work[j]>work[j+1]: work[j],work[j+1]=work[j+1],work[j]
            rule=f"왼쪽부터 인접한 두 값을 비교하여 앞이 크면 교환한다. 한 패스마다 확정된 오른쪽 끝 원소를 제외하며 {passes}패스 수행한다"
            detail=f"각 패스는 남은 구간의 최댓값을 오른쪽 끝으로 보내므로 {passes}개 큰 원소가 확정됩니다."
        else:
            for p in range(passes):
                j=min(range(p,len(work)),key=lambda k:work[k])
                work[p],work[j]=work[j],work[p]
            rule=f"남은 구간의 최솟값을 찾아 그 구간의 맨 앞과 교환하는 선택을 {passes}회 수행한다"
            detail=f"각 선택은 남은 구간의 최솟값 하나를 앞쪽에 확정하므로 {passes}개 작은 원소가 확정됩니다."
        alternate=raw.copy(); alternate[0],alternate[1]=alternate[1],alternate[0]
        qs.append(_q(1,num,f"{sortname} 정렬의 중간 상태",
            f"배열 {_arr(raw)}를 오름차순 {sortname} 정렬한다. 인덱스는 0부터 시작한다. 다음 규칙을 적용한 직후 배열은?\n{rule}.",
            _arr(work), [_arr(sorted(raw)),_arr(raw),_arr(alternate),_arr(list(reversed(work))),_arr(sorted(raw,reverse=True))],
            f"{detail} 주어진 비교·교환 규칙을 적용한 결과는 {_arr(work)}입니다. 전체 정렬 완료 상태와 중간 단계의 상태를 구분해야 합니다."))
    records=[("가",2+3*r),("나",1+3*r),("다",2+3*r),("라",1+3*r),("마",3+3*r)]
    records=list(list(itertools.permutations(records))[(r*7)%120])
    asc=r%2==0
    ordered=sorted(records,key=lambda x:x[1],reverse=not asc)
    show=lambda rows:"["+", ".join(f"({a}, {b})" for a,b in rows)+"]"
    unstable=ordered.copy()
    equal = next((i,j) for i in range(len(ordered)) for j in range(i+1,len(ordered)) if ordered[i][1]==ordered[j][1])
    unstable[equal[0]],unstable[equal[1]]=unstable[equal[1]],unstable[equal[0]]
    qs.append(_q(1,14,"안정 정렬",
        f"접수 자료 {show(records)}를 숫자 키만 기준으로 {'오름차순' if asc else '내림차순'} 안정 정렬한다. 같은 키인 자료의 문자 이름으로 다시 정렬하지 않는다. 결과는?",
        show(ordered), [show(unstable),show(list(reversed(ordered))),show(records),show(sorted(records,key=lambda x:x[0]))],
        f"안정 정렬은 같은 숫자 키를 가진 자료의 입력 상대 순서를 유지합니다. 숫자를 {'작은' if asc else '큰'} 순서로 배치하면서 같은 키의 순서를 보존하면 {show(ordered)}가 됩니다."))
    m=7+r%5
    base=2+3*r
    keys=[base,base+m,base+2*m,base+1]
    table=[None]*m
    positions=[]
    for key in keys:
        pos=key%m
        while table[pos] is not None: pos=(pos+1)%m
        table[pos]=key;positions.append(pos)
    result=positions[-1]
    qs.append(_num(1,15,"선형 조사 해시",
        f"크기 {m}의 빈 해시 테이블에서 인덱스는 0~{m-1}, h(k)=k mod {m}이다. 충돌하면 (현재 인덱스+1) mod {m}로 이동하여 첫 빈 칸에 저장한다. 키 {_arr(keys)}를 차례로 넣을 때 마지막 키 {keys[-1]}의 저장 인덱스는?",
        result, f"각 키의 저장 인덱스는 순서대로 {_arr(positions)}입니다. 마지막 키도 자신의 해시 위치부터 이미 사용 중인 칸을 건너뛰므로 인덱스 {result}에 저장됩니다.",
        alternatives=[(result+1)%m,(result+2)%m,(result+3)%m,(keys[-1]%m)]))
    factor=2+r%3
    add=1+r%4
    depth=3+r//7
    initial=1+r%2
    trace=[initial]
    for _ in range(depth):trace.append(factor*trace[-1]+add)
    result=trace[-1]
    qs.append(_num(1,16,"재귀식 계산",
        f"다음 함수에서 f({depth})의 반환값은? 정수 오버플로는 없다.\nf(n):\n    if n == 0: return {initial}\n    return {factor} * f(n-1) + {add}",
        result,f"기저값 f(0)={initial}부터 주어진 식을 차례로 대입합니다. f(0)부터 f({depth})까지의 값은 {_arr(trace)}이므로 최종 결과는 {result}입니다.",
        alternatives=[trace[-2],result-add,result+add,factor**depth]))
    n=4+r
    extra=r%3
    result=n*(n+1)//2+n*extra
    qs.append(_num(1,17,"중첩 반복문의 실행 횟수",
        f"다음 의사 코드에서 visit은 총 몇 번 호출되는가? 반복의 양 끝값을 포함하며 visit 자체는 반복 횟수를 바꾸지 않는다.\nfor i = 1 to {n}:\n    for j = 1 to i + {extra}:\n        visit()",
        result, f"안쪽 반복 횟수는 각 i마다 i+{extra}입니다. 따라서 1부터 {n}까지의 합 {n*(n+1)//2}에 {n}×{extra}를 더한 {result}회가 됩니다.",
        "회",[n*n,n*(n+1)//2,result+n,result-1]))
    vertices=6+r
    edges=vertices+1+r%5
    result=edges-vertices+2
    qs.append(_num(1,18,"순환 복잡도",
        f"연결된 한 개의 제어 흐름 그래프가 노드 N={vertices}개, 간선 E={edges}개를 갖는다. 이 문제에서는 순환 복잡도 V=E-N+2를 사용한다. V는?",
        result,f"연결 성분이 한 개인 경우 제시된 식에 노드 수와 간선 수를 대입합니다. V={edges}-{vertices}+2={result}이며 간선 수 자체를 복잡도로 사용하지 않습니다.",
        alternatives=[edges-vertices,edges-vertices+1,vertices,edges]))
    dags=[[("A","C"),("B","C"),("C","E"),("D","F"),("E","F")],
          [("A","B"),("A","D"),("B","E"),("C","E"),("D","F")],
          [("B","A"),("C","D"),("A","E"),("D","E"),("E","F")],
          [("A","D"),("B","D"),("B","E"),("C","F"),("D","F")],
          [("C","A"),("A","D"),("B","E"),("D","F"),("E","F")],
          [("A","C"),("C","B"),("B","D"),("A","E"),("D","F")],
          [("A","B"),("B","C"),("D","E"),("E","F"),("C","F")]]
    relations=dags[r%7]
    tasks=list("ABCDEF")
    valid=lambda p:all(p.index(a)<p.index(b) for a,b in relations)
    permutations=list(itertools.permutations(tasks))
    good=[p for p in permutations if valid(p)]
    bad=[p for p in permutations if not valid(p)]
    selected=good[(r//7)%len(good)]
    if r//7==0:
        suffix="선행 조건을 모두 만족하는 전체 실행 순서는?"
        correct=" → ".join(selected)
        incorrect=[" → ".join(p) for p in bad[0::max(1,len(bad)//4)]][:4]
        explanation=f"화살표 앞의 작업이 뒤의 작업보다 먼저 완료되어야 합니다. {correct} 순서는 제시된 모든 선행 조건을 만족하며, 다른 선택지는 하나 이상의 선행 조건을 거꾸로 수행합니다."
    else:
        k=2 if r//7==1 else 3
        done=set(selected[:k])
        ready={task for task in tasks if task not in done and all(a in done for a,b in relations if b==task)}
        suffix=f"이미 {_set_text(done)} 작업을 완료했다. 지금 즉시 시작할 수 있는 미완료 작업의 전체 집합은?"
        correct=_set_text(ready)
        incorrect=[_set_text(set(tasks)-done),_set_text(done),_set_text(set(tasks)-done-ready),_set_text(ready|done),_set_text(set(tasks))]
        explanation=f"완료되지 않았고 그 작업의 모든 선행 작업이 완료된 경우에만 지금 시작할 수 있습니다. 각 미완료 작업의 선행 조건을 검사하면 {_set_text(ready)}가 해당하며, 아직 선행 조건이 남은 작업은 제외합니다."
    qs.append(_q(1,19,"의존 작업의 실행 순서",
        "빌드 작업의 선행 조건이 다음과 같다. A→B는 A 완료 후 B를 시작한다는 뜻이며 표시하지 않은 의존은 없다.\n"+", ".join(f"{a}→{b}" for a,b in relations)+"\n"+suffix,
        correct,incorrect,explanation))
    qs.append(_cat(1,20,r,"테스트 활동 구분",TEST_TYPES))
    return qs


def generate(round_index: int):
    if isinstance(round_index, bool) or not isinstance(round_index,int) or not 0<=round_index<21:
        raise ValueError("round_index must be an integer from 0 to 20")
    return _design(round_index)+_development(round_index)


def self_test():
    all_questions=[]
    schema={"subject","number","topic","stem","options","answer","explanation"}
    for r in range(21):
        qs=generate(r)
        assert len(qs)==40
        for subject in (0,1):
            selected=[q for q in qs if q["subject"]==subject]
            assert sorted(q["number"] for q in selected)==list(range(1,21))
        for q in qs:
            assert set(q)==schema
            assert len(q["options"])==len(set(q["options"]))==4
            assert 1<=q["answer"]<=4
            assert len(q["explanation"].split(". "))>=2
            assert len(q["explanation"]) >= 35
            assert all(isinstance(q[k],str) and q[k].strip() for k in ("topic","stem","explanation"))
        all_questions+=qs
    assert len(all_questions)==840
    stems=[q["stem"] for q in all_questions]
    assert len(set(stems))==840, "Duplicate stems"
    assert generate(5)==generate(5), "Generation must be deterministic"
    return {"questions":len(all_questions),"unique_stems":len(set(stems)),"rounds":21,"subjects":2,"per_subject_per_round":20}


if __name__ == "__main__":
    print(json.dumps(self_test(),ensure_ascii=False))
