# AICut

AI와 함께 쓰는 윈도우용 영상 편집 프로그램. 브이로그, 게임, 강의, 리뷰 등 어떤 영상이든 가로(16:9)와 세로(9:16)로 편집하고 썸네일까지 만든다.

화면은 왼쪽 소스, 가운데 영상·이미지, 오른쪽 AI 채팅, 아래 타임라인.

- **영상**: 컷 나누기, 자막(Whisper 초안 → 직접 수정), 짤·효과음, 스탬프, 미리보기, 렌더
- **이미지**: 썸네일용 레이어 편집, 누끼, 붓 다듬기, PNG·JPG 저장
- **AI 채팅**: 클로드, 지피티, 제미나이, 그록 중 설정에서 연결한 AI 를 골라 편집을 맡기고, 되돌리기 한 번으로 취소
- **설정** (Ctrl+,): 일반, AI 연결, 편집 기본값, 경로, 글꼴·효과
- **내 것 추가**: 소스 파일·폴더, 글꼴(ttf·otf), 효과 영상(초록·파랑·검정·투명 배경), 자막 효과. 왼쪽 위 "추가"를 누르거나 파일을 끌어다 놓는다. 자막 효과는 저장해 두고 파일로 주고받을 수 있다
- **구도 잡기·장면 캡처**: 원본 전체를 보면서 쇼츠에 보일 곳을 네모로 고르고 확대한다. 같은 원본에서 한 곳을 더 잘라 작은 화면으로 얹을 수 있다

## 구성

| 위치 | 내용 |
|---|---|
| `_editor/src` | Electron + React 화면과 메인 프로세스 |
| `_editor/py` | 화면이 부르는 Python 작업기 (자막, 파형, 누끼, 장면 캡처) |
| `_tools` | 렌더 엔진 (`compose_short.py`, `auto_short.py`) |

`_editor` 와 `_tools` 는 나란히 있어야 한다.

## 설치

[릴리스](https://github.com/sunsangnim/AICut/releases/latest)에서 `AICut-Setup-x.y.z.exe` 를 받아 실행한다 (Windows 10·11 64비트). Python, ffmpeg, 글꼴이 같이 들어 있어서 따로 깔 것은 없다. 처음 켜면 마법사가 작업 폴더를 만들고 추가 기능과 AI 연결을 묻는다. 새 버전은 앱이 알아서 받아 둔다 (설정 → 일반에서 끌 수 있다).

- 추가 기능은 골라서 받는다: 자막 초안 (엔비디아 약 7GB, 그 외 약 2GB), 누끼 (약 355MB)
- 서명이 없어서 윈도우가 "PC를 보호했습니다"를 띄울 수 있다. 추가 정보 → 실행

## 개발

```
cd _editor
npm install
npm run kit -- <글꼴 폴더>   # vendor/ 에 Python, ffmpeg, 글꼴을 채운다 (처음 한 번)
npx electron-vite build
npx electron .
npm run dist                 # dist/ 에 설치 파일을 만든다
```

릴리스에는 `AICut-Setup-x.y.z.exe`, 같은 이름의 `.blockmap`, `latest.yml` 세 파일을 모두 올린다. 설치된 앱은 `latest.yml` 을 보고 새 버전을 찾고, 그 안의 서명이 맞을 때만 받는다. 서명 열쇠는 `node scripts/sign.mjs new` 로 만든다 (저장소에 넣지 않는다).

큰 파일 폴더에 직접 만든 `_venv` 와 `_fonts` 가 있으면 같이 든 것 대신 그것을 쓴다. 기본 경로는 `_editor/src/main/paths.ts`.

## 점검

```
npx tsc --noEmit
npx vitest run
```
