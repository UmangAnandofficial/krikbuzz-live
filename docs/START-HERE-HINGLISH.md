# Krikbuzz Live ko kaise samjhein

Socho tum Mumbai mein India vs Australia dekh rahe ho aur tumhara dost Patna mein. Ek delivery hoti hai. Dono ke phone par wahi score ek second ke andar aana chahiye. Tumhara network chala jaaye toh phone ko wapas aate hi batana hai ki kaunsi delivery tumne last dekhi thi. Yehi is problem ka core hai.

## 1. Ek over, poora project

India 10 overs ke baad **80/2** par hai. Tumne over 11 ke liye **6–10** chuna. Tumhare dost ne **11+** chuna.

| Delivery | Score | Overs | Server par kya hua |
|---|---|---|---|
| Single | 81/2 | 10.1 | Over 11 lock, over 12 open. Strike change hui. |
| Wide | 82/2 | 10.1 | Score aur seq badhe. Legal ball count wahi raha. |
| Four | 86/2 | 10.2 | Batter ko chaar runs mile. |
| Dot | 86/2 | 10.3 | Runs wahi rahe. Ek legal ball badhi. |
| Wicket | 86/3 | 10.4 | Naya batter aaya. |
| Double | 88/3 | 10.5 | Do runs aur mile. |
| Single | 89/3 | 11.0 | Over complete. Predictions score hui. |

Saat events the, chhe legal balls thi, nau runs aaye. Tumhe 10 points aur dost ko 3 points mile. Agar 12 runs aate aur tumne 0–5 chuna hota toh tumhe 0 milta. Ye exact scenario `backend/tests/test_contract.py` mein chalta hai.

**Run rate** ke liye runs ko 6 se multiply karke legal balls se divide karte hain. 89 × 6 ÷ 66 = 8.09 runs per over. 10.5 ka matlab 10 overs aur 5 balls hai. Ise decimal 10.5 maan loge toh calculation galat ho jayegi.

## 2. Ek ball ki journey

```text
simulator → delivery aur naya score → database commit → WebSocket → phone
                                            ↓
                                   AI commentary → usi seq par update
```

1. **Simulator** har kareeb 2.6 seconds par delivery banata hai. External cricket feed kharidne ki zaroorat nahi hai. 20 overs, 10 wickets ya chase complete hone par innings khatam hoti hai. Do innings ke baad naya game shuru hota hai.
2. **FastAPI backend** score, wickets, extras, strike, batter aur bowler ke stats calculate karta hai. Ek transaction mein ball, match state aur over ke points save hote hain. Agar save fail hua toh adhura score kisi ko broadcast nahi hota.
3. **WebSocket** server aur phone ke beech ek khula connection hai. Nayi ball aate hi server usse sabhi connected fans ko bhejta hai. REST API login, history, picks, chat aur sawaalon ke liye hai.
4. **React** pehli baar scorecard ka snapshot leti hai. Har agle event par frontend ka scoring function chalati hai. Device par last saved score offline bhi khul sakta hai.
5. **AI** alag process mein chalti hai. Pehle facts se ek line dikh jaati hai. Model wali line ready hone par usi ball ka text replace hota hai. Score dobara add nahi hota.

## 3. Judges ke teen sawaal

### Network gaya. Missed balls kaise milengi?

“Har delivery ka ek unique, badhta hua number hai, jise seq kehte hain. Wide bhi ek event hai. Mera phone 42 tak pahuncha tha. Server 47 par hai. Main `/ws?matchId=demo&since=42` se connect karta hoon. Server database se 43 se 47 tak order mein bhejta hai. Agar replay ke beech 48 aa gayi, toh woh bhi log mein hai. Replay complete hone tak us socket ko direct live broadcast se alag rakhte hain. Client duplicate ignore karta hai aur gap par apna last accepted number bhejkar reconnect karta hai.”

**Dikhao** — Chrome DevTools ke Network tab mein WS frames kholo. Network ko 6–8 seconds offline karo. Online pe wapas aakar naye connection ka `since` aur uske baad ke numbers dikhao. Refresh ki zaroorat nahi hai.

### AI fake stats kaise avoid karti hai?

“Ball ka result simulator decide karta hai. AI ko wahi facts milte hain. Top scorer ke liye server stored batting figures compare karta hai. Model ko sirf un verified facts se banne wale answers generate karne dete hain. Output approve hone ke baad hi dikhta hai. Agar data ya supported calculation nahi hai, toh app refusal deti hai.”

**Dikhao** — Ask mein “Who is the top scorer?” poochho. Scorecard par verify karo. Phir “Who will win tomorrow?” poochho. Answer ke neeche delivery number dikhta hai. Tab tak live score aage badh sakta hai.

### Ek lakh fans par sabse pehle kya slow hoga?

“Read-only viewers ke liye pehle socket memory, network bandwidth aur ek process ke fan-out time ko measure karunga. Agar har event 500 bytes ka ho, toh ek lakh fans ke liye ek broadcast ka raw payload lagbhag 50 MB hai. Ismein TLS, chat ya commentary ka overhead abhi add nahi hua. Agar fans ek saath picks ya chat bhejte hain toh SQLite writer aur local AI queue bhi bottleneck ban sakte hain.”

“WebSocket servers ko load balancer ke peeche split karunga. Ek authoritative simulator hoga, Redis se servers ko updates milenge, aur durable replay ke liye shared Postgres hoga. Slow sockets ko unlimited data queue karne ki jagah cursor se resume karwaunga. Commentary ek ball par ek baar generate hogi. Metrics mein p99 delay, missed seq, reconnect backlog, DB write latency aur AI queue time dekhunga.”

**Honest test claim** — Local test mein 50 clients verify kiye hain. Ek lakh users ka design estimate hai. Redis demo mein dono FastAPI instances ek hi machine par SQLite disk share karte hain.

## 4. Demo ka 2-minute order

| Time | Kya dikhana hai |
|---|---|
| 0–20 seconds | Mobile scoreboard, live over, ball-by-ball feed, wide par unchanged legal count |
| 20–40 seconds | Sign in, next over pick, locked choice aur Leaderboard |
| 40–65 seconds | Do tabs mein chat, abusive message par rejection, scored pick |
| 65–90 seconds | Ask ka supported answer aur future prediction par refusal |
| 90–110 seconds | Offline scorecard, phir reconnect par missed balls |
| 110–120 seconds | 50-client test ka actual output aur scaling ka ek trade-off |

## 5. Project ko kaise padhein

Sabse pehle [React entry point](../frontend/src/main.jsx) aur [App](../frontend/src/App.jsx) dekho. Yahan se pata chalta hai ki screen par kaunse components aate hain. Ab [FastAPI entry point](../backend/main.py) kholo. Isme application start hote hi database aur WebSocket hub ready hote hain.

**Ek button ko end-to-end trace karo.** [Predict.jsx](../frontend/src/components/Predict.jsx) mein 6–10 choose karo. [api.js](../frontend/src/services/api.js) POST request bhejta hai. [FastAPI route](../backend/api/matches.py) signed-in fan ko verify karta hai. [Store](../backend/db/store.py) target over check karke pick save karta hai. Over khatam hote hi points calculate hote hain aur [hub](../backend/services/hub.py) leaderboard bhejta hai.

Local server chalne par [FastAPI docs](http://localhost:3000/docs) kholo. GET matches chalao. Response mein `nextPrediction` dhoondo. Yahi wo over hai jiske liye fan abhi pick kar sakta hai.


| File | Khud kya trace karna hai |
|---|---|
| [Scoring](../backend/core/cricket.py) | `deliver` aur `_apply_legal` mein wide aur wicket ka difference |
| [Storage](../backend/db/store.py) | Kaise ek hi over par double pick rukti hai |
| [API](../backend/api/matches.py) aur [simulator](../backend/services/live.py) | `tick` se broadcast aur AI alag kaise chalte hain |
| [Socket hub](../backend/services/hub.py) | `_replay`, `cursor` aur live mode ka switch |
| [Browser](../frontend/src/hooks/useMatch.js) | Last seq, offline copy aur reconnect |
| [AI](../backend/services/ai.py) aur [facts](../backend/services/facts.py) | Kaunse facts allowed hain aur kis situation mein refusal aata hai |

**Khud karke dekho** — `backend/tests/test_cricket.py` mein wide ko dot ball se replace karne par kya badlega, pehle guess karo. Phir test run karo aur result compare karo. Interview mein is ek example se tum scoring, sequencing aur prediction locking teeno explain kar sakte ho.
