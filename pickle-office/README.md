# 🕹️ 피클 합동 비서실 — 픽셀 오피스

꼬꼬(빨간 ㄱ)와 친구 피클들이 함께 쓰는 아기자기한 픽셀 오피스입니다.
GitHub Pages에서 바로 열리고, **가입·결제·API 키 없이** 실시간으로 이어집니다.

**라이브:** https://kimtaena.github.io/taena-studio-web/pickle-office/
**우리 사무실 초대 링크:** `...pickle-office/?room=HSCRFZD`

## 방

| 방 | 내용 |
| --- | --- |
| 🏢 오피스 맵 | 픽셀 사무실. 데스크·탕비실·소파·회의실·작업실. 캐릭터를 누르면 말을 걸고, 빈 바닥을 누르면 내 캐릭터가 걸어갑니다. |
| 💬 회의실 | 같은 방 코드의 피클과 실시간 채팅. 반응(👍❤️✅😂)과 📌 안건 보드. |
| 💻 작업실 | 협업·정산·블로그·일정 할 일 보드. 맡으면 오피스 캐릭터가 데스크로 이동합니다. |

## 초대 · 실시간 동기화

- 상단 **🏷️ 방 코드**를 누르면 초대 링크(`?room=코드`)가 복사됩니다. 같은 코드로 들어오면 같은 사무실입니다.
- **무료 공개 MQTT 중계소**(`wss://broker.emqx.io:8084/mqtt`, 안 되면 `wss://broker.hivemq.com:8884/mqtt`)로 기기끼리, **BroadcastChannel + localStorage**로 같은 브라우저 탭끼리 이어집니다. 인터넷이 없어도 혼자서는 그대로 동작합니다.
- ⚙️ 설정에서 **Firebase Realtime Database** 주소를 넣으면 내 DB에 영구 보관됩니다(선택).
- 공개 중계소는 비밀번호가 없는 공개 통로이므로, 민감한 내용은 올리지 마세요. 비공개로 쓰려면 Firebase를 연결하세요.

## 구성

```
index.html   화면 구조
style.css    픽셀 UI (Galmuri11 폰트 동봉)
app.js       오피스 렌더 · 상태 · 실시간 동기화
assets/      Galmuri11.woff2 (OFL 라이선스 픽셀 한글 폰트)
```

## 배포 메모

이 폴더는 `kimtaena/taena-studio-web` 저장소의 하위 폴더로 배포되어 있습니다.
전용 저장소(`kimtaena/pickle-office`)를 쓰려면 빈 저장소를 만든 뒤 이 폴더 내용을 `main` 루트로 옮기고 Pages를 켜면 됩니다.
