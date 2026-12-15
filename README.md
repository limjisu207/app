# 혼저 먹읍서

제주에 온 관광객에게 지역·기분·날씨·메뉴에 맞는 제주 음식을 추천하고, 근처 평이 좋은 가게 TOP 5를 보여 주는 웹앱이에요.

## 실행 방법

1. `config.example.js`를 복사해서 이름을 `config.js`로 바꿔요.
2. `config.js`에 구글 지도 API 키를 넣어요. 자세한 방법은 `API키_설정방법.md`를 보세요.
3. 이 폴더에서 아래 명령을 실행해요.

   ```
   powershell -ExecutionPolicy Bypass -File server.ps1
   ```

4. 브라우저에서 http://localhost:5500 을 열어요.

> `config.js`는 API 키가 들어가는 파일이라 깃허브에 올리지 않아요.