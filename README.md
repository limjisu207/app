# 제주 여행 도우미

이 폴더에는 두 가지 웹앱이 있어요.

| 파일 | 내용 |
|---|---|
| `index.html` | **오름 감귤연구소 · 오름 이야기 길** — 오름을 걷고 이야기를 읽고 병을 가져가는 여행 도우미 앱 (클릭해서 둘러보는 프로토타입). 오름 정보는 `oreums.json`을 써요. 기획 문서는 `docs/`에 있어요. |
| `honjeo.html` | **혼저 먹읍서** — 지역·기분·날씨·메뉴에 맞는 제주 음식을 추천하고, 근처 평이 좋은 가게 TOP 5를 보여 주는 웹앱 |

## 실행 방법 (혼저 먹읍서)

1. `config.example.js`를 복사해서 이름을 `config.js`로 바꿔요.
2. `config.js`에 구글 지도 API 키를 넣어요. 자세한 방법은 `API키_설정방법.md`를 보세요.
3. 이 폴더에서 아래 명령을 실행해요.

   ```
   powershell -ExecutionPolicy Bypass -File server.ps1
   ```

4. 브라우저에서 http://localhost:5500/honjeo.html 을 열어요.

`index.html`(오름 이야기 길)은 API 키가 필요 없어요. 같은 서버로 http://localhost:5500 을 열면 돼요.

> `config.js`는 API 키가 들어가는 파일이라 깃허브에 올리지 않아요.