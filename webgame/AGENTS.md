# LAZINISM ARCADE (`webgame/`) 공통 개발 규칙

이 폴더(`lazinism.github.io/webgame/`)는 **설치 없이 PC와 모바일 브라우저에서 링크 하나로 즉시 실행되는 무설치 웹게임 아케이드**입니다.
새로운 대화창에서 허브나 신규 게임을 작업할 때 아래 규칙을 기본으로 따릅니다.

---

## 1. 핵심 기조 (무설치 · 크로스 디바이스)
- **무설치 정적 배포**: GitHub Pages(`https://lazinism.github.io/webgame/`) 및 로컬 `file://` 직접 실행 모두 정상 동작해야 합니다.
  - 빌드 단계 없이 실행 가능해야 하며, 필요 시 경량 라이브러리(`Three.js`, `Matter.js`, `PixiJS`, `Phaser`, `Tone.js` 등)는 **CDN**으로 로드할 수 있습니다.
  - 가능하면 ES 모듈(`type="module"`) 대신 일반 `<script>`를 사용해 로컬 `file://` 직접 열기에서도 CORS 오류 없이 동작하게 합니다(CDN ESM이 꼭 필요한 경우에만 예외).
- **PC + 모바일 동시 대응**:
  - **PC**: 키보드(WASD / 방향키 / Space·P 일시정지 / Enter 시작·재시작) + 마우스 지원
  - **모바일**: 터치 친화 UI(원터치 슬라이드·드래그·탭), 반응형 `100dvh` 레이아웃, `touch-action: none` · `user-select: none` · iOS Safari `touchmove` 스크롤 방지 적용
- **유저 중심 UI 문구**:
  - 허브 및 모든 웹게임 화면(푸터, 배지, 안내문 등)에는 개발·확장 구조 설명이나 내부 용어(`TBD`, 폴더 확장 안내 등)를 노출하지 않고, 실제 플레이어에게 필요한 문구만 표시합니다.

---

## 2. 디렉토리 구조 & 새 게임 추가 규칙
```text
webgame/
├── AGENTS.md               ← 본 공통 규칙 파일
├── index.html              ← LAZINISM ARCADE 허브 페이지 (`GAMES` 배열로 목록 관리)
├── bridge-blitz/           ← 게이트 스쿼드 슈터 (독립 폴더)
│   ├── index.html
│   ├── style.css
│   ├── game.js
│   └── audio.js
└── <new-game-slug>/        ← 신규 게임은 모두 소문자 케밥케이스 하위 폴더에 독립 구성
```

### 신규 게임 필수 체크리스트
1. **독립 하위 폴더**: `webgame/<game-slug>/` 안에 모든 파일 배치.
2. **허브 복귀 버튼**: 시작 화면 및 게임오버 화면 좌측 상단에 `← 게임 목록` 링크(`href="../"`) 배치 (로컬 `file://` 실행 시에만 `../index.html`로 자동 보정).
3. **버전 배지 & 캐시 버스팅**:
   - 시작 화면과 종료 화면 우측 하단에 작은 버전 배지(`vX.Y.Z`) 표시 (`APP_VERSION` 상수로 동기화).
   - `index.html`에서 로드하는 CSS/JS에 `?v=X.Y.Z` 쿼리 파라미터를 붙여 브라우저 캐시 방지.
4. **자동 일시정지 (싱글/멀티 구분)**:
   - **싱글/로컬 모드**: `window.blur`, `document.visibilitychange`(`document.hidden`), `window.pagehide` 시 입력 상태 초기화 후 즉시 일시정지.
   - **온라인 멀티플레이 모드**: 창 이탈이나 일시정지 버튼(`⏸`/`P`/`Esc`)이 게임 진행(방장 물리·AI·턴 타이머)을 멈추지 않으며, 본인 화면에 메뉴(계속하기/나가기 등)만 오버레이로 표시.
   - Windows 브라우저 단독 `Alt` 입력(`keydown`/`keyup`)에는 플레이 중 `e.preventDefault()`를 걸어 메뉴바 포커스 이탈 오작동 방지.
5. **로컬 최고 기록**: `localStorage`에 고유 키(예: `<game_slug>_best_score_v1`)로 저장.
6. **허브 등록**: 새 게임이 플레이 가능해지거나 버전이 올라가면 `webgame/index.html`의 `GAMES` 배열에 항목/버전을 반영(`bestScoreKey` 연결 시 허브 카드에도 최고 기록 표시).

---

## 3. 대화창 역할 분리 운영 규칙
- **Bridge Blitz 관리 대화창**: `webgame/bridge-blitz/` 작업 전담.
- **웹게임 허브 관리 대화창**: `webgame/index.html` 및 아케이드 공통 UI/정책 작업 전담.
- **신규 게임 제작 대화창**: 게임당 1개 대화창을 열어 `webgame/<game-slug>/` 작업 전담.
- 여러 대화창을 동시에 열었을 때 `git add / commit / push`가 동시에 겹치지 않도록 주의합니다.

---

## 4. Git 커밋 규칙
- 이 저장소의 상위 `.git`은 `lazinism.github.io` 루트에 있습니다.
- 로컬 Git에 전역 `user.name`/`user.email`이 비어 있을 수 있으므로 커밋 시 기존 저장소 작성자(`귀챠니즘 <yjm0003@naver.com>`)를 사용합니다.
- 사용자가 명시적으로 요청할 때만 `git push`를 수행합니다.

---

## 5. 토큰 및 할당량 절약 규칙 (Token & Quota Efficiency Rules)

1. **브라우저·스크린샷 자율 검증 제한 (필수)**
   - 헤드리스 Chrome 실행 및 `run_verify.py` 등 검증 스크립트·스크린샷(`verify_*.png`) 분석은 **사용자가 명시적으로 "테스트해줘", "렌더링 확인해줘", "스크린샷으로 검증해줘"라고 지시한 경우에만** 실행합니다.
   - 단순 밸런스 수치 조정, CSS/텍스트 수정, 허브(`webgame/index.html`) 카드 등록 시에는 브라우저 실행 및 시각 검증을 생략하고 코드 문법 정합성만 확인합니다.
   - 검증 스크립트 실행이 실패할 경우 **최대 2회까지만** 수정·재실행합니다. 2회 초과 시 자율 수정 루프를 즉시 중단하고 실패 원인과 수동 확인 방법을 사용자에게 보고합니다.
   - 검증용 임시 스크립트(`run_verify.py`)와 스크린샷 이미지는 작업 종료 시 삭제하거나 커밋 대상에서 제외합니다.

2. **파일 탐색 및 부분 읽기 원칙**
   - 경로가 명확한 파일(`webgame/index.html`, 대상 게임 폴더 내 파일)은 전체 디렉터리 검색 없이 직접 조회합니다.
   - 500줄 이상의 파일은 전체를 반복해서 읽지 말고, 수정이 필요한 함수나 상수 블록의 라인 범위만 지정하여 부분 조회합니다.

3. **신규 게임 파일 모듈화 (500줄 내외 권장)**
   - 새 게임을 제작할 때 단일 `game.js`에 모든 코드를 몰아넣지 않습니다. 처음부터 `constants.js`(밸런스·색상 상수), `audio.js`(Web Audio 효과음), `renderer.js`(캔버스 렌더링), `game.js`(코어 로직) 등 역할별로 분리해 파일당 약 500줄 이하를 권장합니다(자연스럽게 600~700줄이 되는 경우 억지 분할은 지양).

4. **Git 명령 간소화**
   - 커밋 및 푸시 요청 시 불필요한 중복 상태 조회(`git show`, `git log` 등)를 연달아 실행하지 않고 `git add` → `git commit` → `git push` 절차만 간결하게 수행합니다.


## Push Approval Notification Rule (푸시 승인 전 알림)

- `git push` 명령을 실행해야 하거나 `Ask` 승인이 필요한 푸시 단계에 진입하기 **직전**에, 먼저 아래 명령을 실행해 Windows 11 알림 배너를 띄운다.
  `powershell -NoProfile -ExecutionPolicy Bypass -File "C:\Users\yjm00\.gemini\config\notify.ps1"`
- 알림 스크립트 실행 시 불필요한 설명 문구는 생략하고 `git push` 단계로 바로 이어간다.