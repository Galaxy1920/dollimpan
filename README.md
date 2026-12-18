# 랜덤 번호 추첨기

1번부터 최대 999번까지 자릿수별 독립 릴(백의 자리·십의 자리·일의 자리)로 추첨하는 웹 애플리케이션입니다. 별도 빌드 없이 정적 파일만으로 동작하여 **GitHub Pages**에 바로 배포할 수 있습니다.

## 주요 기능

- **최대 번호 설정 (1 ~ 999)**: 우측 상단 메뉴(≡)를 열어 숫자 직접 입력 또는 `−`/`+` 버튼으로 설정
- **상태별 테마 색상**:
  - 대기 중(`추첨하기`): 청록색 테두리 및 메뉴 아이콘
  - 추첨 중(`추첨 중`): 노란색 테두리 및 메뉴 아이콘
  - 추첨 완료(`추첨 완료!`): 초록색 테두리 및 메뉴 아이콘
- **자릿수별 슬롯 릴 회전 모션**:
  - 최대 번호와 상관없이 세 자릿수 릴(백·십·일)이 모두 `0 ~ 9`로 독립적으로 회전합니다.
  - 당첨 번호는 `crypto.getRandomValues` 기반 균등 난수로 `1 ~ 최대 번호` 범위에서만 선택되므로, 예를 들어 최대 번호가 `254`이면 백의 자리 릴도 `0 ~ 9`로 돌아가지만 정지하는 숫자는 `0, 1, 2`만 나옵니다.
- **설정 드로어 (블러 배경)**:
  - **중복 방지**: 체크 시 이미 추첨된 번호를 제외하고 추첨하며 남은 번호 수를 표시합니다.
  - **효과음**: Web Audio API 기반 클릭/정지/당첨 효과음 켜기·끄기
  - **추첨 이력**: 추첨 회차, 번호, 시각 기록 및 복사·초기화 지원 (`localStorage` 자동 저장)
  - **삼일고등학교 링크**: 클릭 시 [https://samilgo.gwe.hs.kr](https://samilgo.gwe.hs.kr)로 이동

## GitHub Actions 기반 GitHub Pages 배포 방법

이 저장소에는 [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) 워크플로우가 포함되어 있어 `main` 브랜치에 푸시할 때마다 자동으로 검증(`node --check app.js`) 후 GitHub Pages에 배포됩니다.

1. GitHub 저장소의 **Settings → Pages**로 이동합니다.
2. **Build and deployment**의 **Source**를 **GitHub Actions**로 선택합니다.
3. `main` 브랜치에 푸시하거나 **Actions → Deploy to GitHub Pages → Run workflow**를 실행하면 배포가 진행됩니다.
4. 배포 완료 후 `https://galaxy1920.github.io/dollimpan/` 에서 바로 사용할 수 있습니다.
