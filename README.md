# 랜덤 번호 추첨기

1번부터 최대 999번까지 자릿수별 독립 릴(백의 자리·십의 자리·일의 자리)로 추첨하는 웹 애플리케이션입니다. 별도 빌드 없이 정적 파일만으로 동작하여 **GitHub Pages**에 바로 배포할 수 있습니다.

## 주요 기능

- **최대 번호 설정 (1 ~ 999)**: 숫자 직접 입력, `+/−` 버튼, 빠른 프리셋(`50`, `100`, `254`, `500`, `999`) 지원
- **자릿수별 제한 회전 릴**:
  - 예: 최대 번호를 `254`로 설정하면 백의 자리 릴은 `0, 1, 2`만 회전하며 십의 자리·일의 자리 릴은 `0 ~ 9`가 독립적으로 회전합니다.
  - 추첨 결과는 `crypto.getRandomValues` 기반 균등 난수로 선택되어 설정 범위를 절대 초과하지 않습니다.
- **추가 옵션**:
  - **중복 방지**: 체크 시 이미 추첨된 번호를 제외하고 추첨하며 남은 번호 수를 실시간 표시합니다.
  - **빠른 추첨**: 릴 회전 시간을 단축합니다.
  - **효과음 토글**: Web Audio API 기반 클릭/당첨 효과음 지원
- **우측 추첨 이력 패널**: 추첨 회차, 번호, 시각 기록 및 복사·초기화 지원 (`localStorage` 자동 저장)

## GitHub Actions 기반 GitHub Pages 배포 방법

이 저장소에는 [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) 워크플로우가 포함되어 있어 `main` 브랜치에 푸시할 때마다 자동으로 검증(`node --check app.js`) 후 GitHub Pages에 배포됩니다.

1. GitHub 저장소의 **Settings → Pages**로 이동합니다.
2. **Build and deployment**의 **Source**를 **GitHub Actions**로 선택합니다.
3. `main` 브랜치에 푸시하거나 **Actions → Deploy to GitHub Pages → Run workflow**를 실행하면 배포가 진행됩니다.
4. 배포 완료 후 `https://galaxy1920.github.io/dollimpan/` 에서 바로 사용할 수 있습니다.
