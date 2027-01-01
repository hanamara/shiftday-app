export interface ElectricalQuestion {
  id: string;
  category: string;
  question: string;
  choices: [string, string, string, string];
  answerIndex: 0 | 1 | 2 | 3;
  explanation: string;
}

export const ELECTRICAL_QUIZ_BANK: ElectricalQuestion[] = [
  {
    id: 'eq-01',
    category: 'KEC 규정',
    question: 'KEC 규정에서 교류 3상 4선식의 L1, L2, L3, 중성선(N), 보호도체(PE) 전선 색상은?',
    choices: [
      '갈색 · 흑색 · 회색 · 청색 · 녹색/노란색',
      '흑색 · 적색 · 청색 · 백색 · 녹색',
      '적색 · 백색 · 청색 · 흑색 · 노란색',
      '갈색 · 청색 · 회색 · 흑색 · 녹색',
    ],
    answerIndex: 0,
    explanation: 'KEC 전선 식별 색상: L1(갈), L2(흑), L3(회), N(청), PE(녹-노랑).',
  },
  {
    id: 'eq-02',
    category: '수변전설비',
    question: '변류기(CT)의 2차측을 운전 중 절대 개방(Open)해서는 안 되는 주된 이유는?',
    choices: [
      '2차측에 과전류가 흘러 코일이 소손되므로',
      '2차측에 고전압이 유기되어 절연파괴 및 소손 위험이 있으므로',
      '1차측 전압이 0V로 떨어지므로',
      '역률이 급격히 진상으로 바뀌므로',
    ],
    answerIndex: 1,
    explanation: 'CT 2차 개방 시 1차 전류가 모두 여자전류가 되어 철심 포화 → 2차측에 고전압 유기!',
  },
  {
    id: 'eq-03',
    category: '수변전설비',
    question: '계기용 변압기(PT/VT)의 2차측을 단락(Short)해서는 안 되는 이유는?',
    choices: [
      '2차측에 고전압이 유기되므로',
      '2차측에 과대한 단락전류가 흘러 소손되므로',
      '지락전류가 발생하므로',
      '주파수가 변동하므로',
    ],
    answerIndex: 1,
    explanation: 'PT는 정전압 변압기이므로 2차 단락 시 과대한 단락전류가 흘러 권선이 소손됩니다.',
  },
  {
    id: 'eq-04',
    category: '변압기',
    question: '단상 변압기 2대로 V-V 결선 시, Δ-Δ 결선(3대) 출력 대비 V결선 출력비와 변압기 이용률은?',
    choices: [
      '출력비 57.7%, 이용률 86.6%',
      '출력비 86.6%, 이용률 57.7%',
      '출력비 50.0%, 이용률 86.6%',
      '출력비 86.6%, 이용률 86.6%',
    ],
    answerIndex: 0,
    explanation: '출력비 = √3/3 = 57.7%, 이용률 = √3/2 = 86.6%! (실기 단골 함정!)',
  },
  {
    id: 'eq-05',
    category: '전력용 콘덴서',
    question: '전력용 콘덴서에 직렬리액터를 설치하는 주된 목적과 실무 용량(제5고조파 제거 기준)은?',
    choices: [
      '제3고조파 제거, 콘덴서 용량의 11%',
      '제5고조파 제거 및 파형 개선, 이론 4% · 실무 6%',
      '잔류전하 방전, 콘덴서 용량의 2%',
      '돌입전류 증가, 콘덴서 용량의 13%',
    ],
    answerIndex: 1,
    explanation: '직렬리액터(SR)는 제5고조파 제거(ωL = 1/(25ωC) → 4%, 여유 포함 실무 6%).',
  },
  {
    id: 'eq-06',
    category: '전력용 콘덴서',
    question: '전력용 콘덴서에 설치하는 방전코일(DC)의 주된 목적은?',
    choices: [
      '역률을 자동으로 제어하기 위해',
      '제5고조파를 억제하기 위해',
      '차단 후 콘덴서에 남은 잔류전하를 방전시켜 감전 방지',
      '지락사고를 검출하기 위해',
    ],
    answerIndex: 2,
    explanation: '방전코일은 전원 차단 후 콘덴서 잔류전하를 신속히 방전해 감전 및 재투입 과전압을 방지.',
  },
  {
    id: 'eq-07',
    category: '역률 계산',
    question: '유효전력 P[kW]의 부하 역률을 cosθ1에서 cosθ2로 개선할 때 필요한 콘덴서 용량 Q[kVar] 공식은?',
    choices: [
      'Q = P (cosθ1 - cosθ2)',
      'Q = P (tanθ1 - tanθ2)',
      'Q = P (sinθ1 - sinθ2)',
      'Q = P (tanθ2 - tanθ1)',
    ],
    answerIndex: 1,
    explanation: '역률 개선 콘덴서 용량: Q = P(tanθ₁ - tanθ₂) [kVar].',
  },
  {
    id: 'eq-08',
    category: '수변전설비',
    question: '피뢰기(LA)의 2가지 기본 구성요소는?',
    choices: [
      '직렬 갭과 특성요소',
      '소호실과 조작기구',
      '1차 권선과 2차 권선',
      '한류퓨즈와 단로기',
    ],
    answerIndex: 0,
    explanation: '피뢰기 구성: 직렬 갭(속류 차단) + 특성요소(이상전압 대지 방전, SiC/ZnO).',
  },
  {
    id: 'eq-09',
    category: '수변전설비',
    question: '피뢰기에서 "제한전압(Residual Voltage)"의 정확한 정의는?',
    choices: [
      '피뢰기가 방전을 개시하는 최소 전압',
      '속류를 차단할 수 있는 최고 상용주파 전압',
      '피뢰기 동작 중(충격전류 방전 중) 피뢰기 단자 간에 남는 전압',
      '계통의 공칭전압에 1.1배를 곱한 전압',
    ],
    answerIndex: 2,
    explanation: '제한전압: 충격전류가 흐르고 있을 때 피뢰기 단자 간에 남는 충격전압의 파고치.',
  },
  {
    id: 'eq-10',
    category: '수변전설비',
    question: '수전설비에서 단로기(DS)의 올바른 용도와 조작 조건은?',
    choices: [
      '부하전류 및 단락전류를 차단한다',
      '무부하 상태에서 전로를 개폐하여 점검 시 회로를 확실히 분리한다',
      '자동으로 지락전류를 검출하여 차단한다',
      '변압기의 1차 전압을 강압한다',
    ],
    answerIndex: 1,
    explanation: '단로기(DS)는 소호능력이 없으므로 반드시 차단기(CB) 개방 후 무부하 상태에서 조작!',
  },
  {
    id: 'eq-11',
    category: '단락 계산',
    question: '백분율 임피던스(%Z)와 정격전류(In)를 알 때 3상 단락전류 Is 공식은?',
    choices: [
      'Is = (%Z / 100) × In',
      'Is = (100 / %Z) × In',
      'Is = (√3 × 100 / %Z) × In',
      'Is = (100 / %Z²) × In',
    ],
    answerIndex: 1,
    explanation: '단락전류 Is = (100 / %Z) × In, 단락용량 Ps = (100 / %Z) × Pn.',
  },
  {
    id: 'eq-12',
    category: '변압기',
    question: '변압기의 최대 효율이 발생하는 부하 조건은?',
    choices: [
      '무부하손(철손) = 부하손(동손)',
      '철손 = 2 × 동손',
      '부하율 = 100%일 때 항상 최대',
      '역률이 0.8일 때',
    ],
    answerIndex: 0,
    explanation: '변압기 최대 효율 조건: 철손(Pi) = 부하손(m²Pc), 즉 최대효율 부하율 m = √(Pi/Pc).',
  },
  {
    id: 'eq-13',
    category: '변압기',
    question: '3상 변압기 병렬운전 조건 중 충족하지 못하면 순환전류가 흘러 권선이 과열되는 조건이 아닌 것은?',
    choices: [
      '극성이 같을 것',
      '권수비(1·2차 정격전압)가 같을 것',
      '각 변위(위상차) 및 상회전이 같을 것',
      '변압기의 정격용량(kVA)이 반드시 동일할 것',
    ],
    answerIndex: 3,
    explanation: '정격용량은 달라도 병렬운전 가능! 단, %임피던스가 같아야 용량에 비례해 부하를 분담합니다.',
  },
  {
    id: 'eq-14',
    category: '조명설비',
    question: '광속법에서 소요 등수(N)를 구할 때 보수율(M, 0<M<1)을 사용하는 공식은?',
    choices: [
      'N = (E × A) / (F × U × M)',
      'N = (E × A × M) / (F × U)',
      'N = (F × U × M) / (E × A)',
      'N = (E × U) / (F × A × M)',
    ],
    answerIndex: 0,
    explanation: '보수율 M(<1)은 분모: N = EA/(FUM). 감광보상률 D(=1/M >1)는 분자: N = EAD/(FU)!',
  },
  {
    id: 'eq-15',
    category: '시퀀스·전동기',
    question: '3상 유도전동기의 Y-Δ 기동법에서 직입기동 대비 기동전류와 기동토크의 크기는?',
    choices: [
      '기동전류 1/√3배, 기동토크 1/√3배',
      '기동전류 1/3배, 기동토크 1/3배',
      '기동전류 1/3배, 기동토크 1/√3배',
      '기동전류 1/2배, 기동토크 1/4배',
    ],
    answerIndex: 1,
    explanation: 'Y-Δ 기동: 상전압 1/√3배 → 기동전류 1/3배, 기동토크도 전압² 비례로 1/3배!',
  },
  {
    id: 'eq-16',
    category: 'KEC 규정',
    question: 'KEC 규정에서 공칭전압 500V 이하(SELV/PELV 제외) 저압 전로의 최소 절연저항 기준은?',
    choices: ['0.2 MΩ', '0.5 MΩ', '1.0 MΩ', '2.0 MΩ'],
    answerIndex: 2,
    explanation: 'KEC 절연저항: SELV/PELV(250V시험) 0.5MΩ, 500V 이하(500V시험) 1.0MΩ, 500V 초과(1000V시험) 1.0MΩ.',
  },
  {
    id: 'eq-17',
    category: '수변전설비',
    question: '비접지 계통에서 지락사고 발생 시 영상전압(V₀)을 검출하기 위해 사용하는 변압기는?',
    choices: ['MOF', 'ZCT', 'GPT (접지형 계기용변압기)', 'CT'],
    answerIndex: 2,
    explanation: 'GPT 3차 오픈델타(개방삼각) 결선으로 영상전압 검출 → OVGR(지락과전압계전기) 동작!',
  },
  {
    id: 'eq-18',
    category: '수변전설비',
    question: '영상전류를 검출하여 지락계전기(GR/SGR)에 공급하는 변성기는?',
    choices: ['ZCT (영상변류기)', 'PT', 'LA', 'COS'],
    answerIndex: 0,
    explanation: 'ZCT(Zero-phase Current Transformer)는 3상 전선 전체를 관통시켜 영상전류를 검출합니다.',
  },
  {
    id: 'eq-19',
    category: '부하율·수용률',
    question: '수용률, 부등률, 부하율 중 일반적으로 항상 1(100%) 이상인 값은?',
    choices: ['수용률', '부하율', '부등률', '역률'],
    answerIndex: 2,
    explanation: '부등률 = (각 수용가 최대수용전력의 합) / (합성 최대수용전력) ≥ 1.',
  },
  {
    id: 'eq-20',
    category: '축전지',
    question: '연축전지(납축전지)와 알칼리 축전지의 셀당 공칭전압은 각각 얼마인가?',
    choices: [
      '연축전지 1.2V, 알칼리 2.0V',
      '연축전지 2.0V, 알칼리 1.2V',
      '연축전지 1.5V, 알칼리 2.2V',
      '연축전지 2.2V, 알칼리 1.5V',
    ],
    answerIndex: 1,
    explanation: '연축전지 공칭전압 = 2.0V/cell, 알칼리 축전지 = 1.2V/cell.',
  },
  {
    id: 'eq-21',
    category: '축전지',
    question: '축전지의 "부동충전 방식"에 대한 올바른 설명은?',
    choices: [
      '정전 시에만 충전기를 켜서 급속 충전하는 방식',
      '축전지의 자기방전을 보충하고 상용 부하전류는 충전기가 부담하며, 일시적 대전류는 축전지가 부담하는 방식',
      '매월 1회 셀 간 전압 불균형을 보정하기 위해 높은 전압으로 충전하는 방식',
      '충전기와 부하를 완전히 분리하여 교대로 충전하는 방식',
    ],
    answerIndex: 1,
    explanation: '부동충전: 자기방전 보충 + 상용부하는 충전기 부담 + 순간 대전류는 축전지 부담!',
  },
  {
    id: 'eq-22',
    category: '시퀀스·PLC',
    question: '시퀀스 회로에서 두 전자접촉기(MC1, MC2)가 동시에 투입되어 단락되는 것을 방지하기 위한 회로는?',
    choices: ['자기유지회로', '인터록(Interlock) 회로', '우선회로', '한시동작회로'],
    answerIndex: 1,
    explanation: '인터록 회로는 상대방의 b접점을 직렬로 연결해 동시 동작(단락)을 원천 방지합니다.',
  },
  {
    id: 'eq-23',
    category: '수변전설비',
    question: '진공차단기(VCB)의 장점으로 옳지 않은 것은?',
    choices: [
      '소형·경량이며 화재 위험이 적다',
      '접점 소모가 적어 보수 점검이 용이하다',
      '개폐 서지(이상전압)가 전혀 발생하지 않아 서지흡수기가 불필요하다',
      '차단 시간이 짧고 소음이 적다',
    ],
    answerIndex: 2,
    explanation: 'VCB는 전류 재단 현상으로 개폐 서지가 발생하므로 몰드변압기/전동기 측에 서지흡수기(SA)가 필요!',
  },
  {
    id: 'eq-24',
    category: '수변전설비',
    question: '수변전설비에서 계기용 변성기(MOF)의 주된 역할은?',
    choices: [
      '지락사고 시 전로를 차단한다',
      '고압·특고압의 전압과 전류를 전력량계(WH)에 맞게 변성해 전력량을 계량한다',
      '역률을 개선한다',
      '낙뢰 서지를 대지로 방전한다',
    ],
    answerIndex: 1,
    explanation: 'MOF(Metering OutFit)는 PT와 CT를 하나의 외함에 수납하여 전력량계에 연결하는 계량용 변성기.',
  },
  {
    id: 'eq-25',
    category: 'KEC 규정',
    question: 'KEC 접지시스템 중 계통 접지(전원측)와 노출도전부(부하측)의 접지극이 서로 독립적으로 설치된 방식은?',
    choices: ['TN-S 계통', 'TN-C 계통', 'TT 계통', 'TN-C-S 계통'],
    answerIndex: 2,
    explanation: 'TT 계통: 첫 T(전원 한 점 직접접지), 둘째 T(부하 노출도전부를 전원 접지와 독립적으로 직접접지).',
  },
  {
    id: 'eq-26',
    category: '전선·전압강하',
    question: '3상 3선식 배전선로(선간전압 기준, 역률 1 근사)의 전압강하 e[V] 간이 공식은?',
    choices: [
      'e = (35.6 × L × I) / (1000 × A)',
      'e = (30.8 × L × I) / (1000 × A)',
      'e = (17.8 × L × I) / (1000 × A)',
      'e = (22.4 × L × I) / (1000 × A)',
    ],
    answerIndex: 1,
    explanation: '단상2선 35.6 / 3상3선 30.8 / 단상3선·3상4선 17.8 (× LI / 1000A)! 실기 필수 암기!',
  },
  {
    id: 'eq-27',
    category: '변압기',
    question: '변압기 보호에 사용되는 "비율차동계전기(87)"의 주된 동작 원리는?',
    choices: [
      '변압기 1차와 2차 전류의 벡터 차가 일정 비율 이상일 때 내부 고장을 검출',
      '유온이 일정 온도 이상 올라갈 때 동작',
      '변압기 탱크 내부 가스 압력 상승으로 동작',
      '영상전압 상승을 검출하여 동작',
    ],
    answerIndex: 0,
    explanation: '비율차동계전기(87)는 1·2차 CT 전류차로 변압기 내부 고장을 고속 검출! (부흐홀츠는 가스 검출)',
  },
  {
    id: 'eq-28',
    category: '변압기',
    question: '유입 변압기에서 내부 고장으로 발생하는 가스를 검출하여 경보·차단하는 기계적 보호계전기는?',
    choices: ['과전류계전기(OCR)', '부흐홀츠 계전기(96)', '지락계전기(GR)', '부족전압계전기(UVR)'],
    answerIndex: 1,
    explanation: '부흐홀츠 계전기는 변압기 본체와 콘서베이터 사이 연결관에 설치해 내부 발생 가스를 검출합니다.',
  },
  {
    id: 'eq-29',
    category: '수변전설비',
    question: '전력퓨즈(PF)의 기능과 한류형 퓨즈의 장점으로 옳은 것은?',
    choices: [
      '과부하 전류만 차단하고 단락전류는 차단 불가',
      '재투입이 가능하여 유지비가 없다',
      '단락전류를 파고치에 도달하기 전에 고속으로 제한·차단할 수 있다',
      '결상 사고를 자동으로 방지한다',
    ],
    answerIndex: 2,
    explanation: '한류형 전력퓨즈는 단락전류를 고속 한류 차단하는 장점이 있으나, 재투입 불가·결상 우려가 단점.',
  },
  {
    id: 'eq-30',
    category: '조명설비',
    question: '형광등·LED 등에서 발생하는 스트로보스코프(플리커) 현상을 경감시키는 대책이 아닌 것은?',
    choices: [
      '인접 등을 3상 교류 각 상에 분산 배선한다',
      '고주파 점등 방식(전자식 안정기)을 사용한다',
      '백열전구와 혼용한다',
      '모든 등을 단상 동일 상에 직렬 연결한다',
    ],
    answerIndex: 3,
    explanation: '플리커 경감: 3상 분산 배선, 고주파 점등, 위상차 2등용 안정기, 직류 점등 등.',
  },
];

/**
 * Anki 스타일 가중치 랜덤 선택: 틀렸거나 '모름'을 누른 문제가 더 높은 확률로 출제됨
 */
export function pickWeightedQuestion(
  missedCounts: Record<string, number>,
  excludeIds: string[] = []
): ElectricalQuestion {
  const candidates = ELECTRICAL_QUIZ_BANK.filter((q) => !excludeIds.includes(q.id));
  const pool = candidates.length > 0 ? candidates : ELECTRICAL_QUIZ_BANK;

  const weights = pool.map((q) => 1 + (missedCounts[q.id] ?? 0) * 3);
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * totalWeight;

  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r <= 0) return pool[i];
  }
  return pool[0];
}
