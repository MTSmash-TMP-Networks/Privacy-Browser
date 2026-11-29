'use strict';
const fields='file edit view history bookmarks profile tools help importBookmarks bookmarksBar fullScreen minimize maximize closeWindow undo redo cut copy paste selectAll about more stop https plain pageActions'.split(' ');
const rows={
 de:'Datei|Bearbeiten|Ansicht|Chronik|Lesezeichen|Profile|Extras|Hilfe|Lesezeichen importieren…|Lesezeichen-Symbolleiste|Vollbild|Minimieren|Maximieren|Fenster schließen|Rückgängig|Wiederherstellen|Ausschneiden|Kopieren|Einfügen|Alles auswählen|Über Privacy Browser|Anwendungsmenü|Laden anhalten|Verbindung verschlüsselt|Verbindung unverschlüsselt|Seitenquelltext anzeigen',
 en:'File|Edit|View|History|Bookmarks|Profiles|Tools|Help|Import bookmarks…|Bookmarks toolbar|Full screen|Minimize|Maximize|Close window|Undo|Redo|Cut|Copy|Paste|Select all|About Privacy Browser|Application menu|Stop loading|Encrypted connection|Unencrypted connection|View page source',
 fr:'Fichier|Édition|Affichage|Historique|Marque-pages|Profils|Outils|Aide|Importer des marque-pages…|Barre personnelle|Plein écran|Réduire|Agrandir|Fermer la fenêtre|Annuler|Rétablir|Couper|Copier|Coller|Tout sélectionner|À propos de Privacy Browser|Menu de l’application|Arrêter le chargement|Connexion chiffrée|Connexion non chiffrée|Code source de la page',
 es:'Archivo|Editar|Ver|Historial|Marcadores|Perfiles|Herramientas|Ayuda|Importar marcadores…|Barra de marcadores|Pantalla completa|Minimizar|Maximizar|Cerrar ventana|Deshacer|Rehacer|Cortar|Copiar|Pegar|Seleccionar todo|Acerca de Privacy Browser|Menú de la aplicación|Detener carga|Conexión cifrada|Conexión sin cifrar|Ver código fuente',
 it:'File|Modifica|Visualizza|Cronologia|Segnalibri|Profili|Strumenti|Aiuto|Importa segnalibri…|Barra dei segnalibri|Schermo intero|Riduci|Ingrandisci|Chiudi finestra|Annulla|Ripristina|Taglia|Copia|Incolla|Seleziona tutto|Informazioni su Privacy Browser|Menu applicazione|Interrompi caricamento|Connessione cifrata|Connessione non cifrata|Sorgente pagina',
 nl:'Bestand|Bewerken|Beeld|Geschiedenis|Bladwijzers|Profielen|Extra|Help|Bladwijzers importeren…|Bladwijzerwerkbalk|Volledig scherm|Minimaliseren|Maximaliseren|Venster sluiten|Ongedaan maken|Opnieuw|Knippen|Kopiëren|Plakken|Alles selecteren|Over Privacy Browser|Toepassingsmenu|Laden stoppen|Versleutelde verbinding|Onversleutelde verbinding|Paginabron bekijken',
 pl:'Plik|Edycja|Widok|Historia|Zakładki|Profile|Narzędzia|Pomoc|Importuj zakładki…|Pasek zakładek|Pełny ekran|Minimalizuj|Maksymalizuj|Zamknij okno|Cofnij|Ponów|Wytnij|Kopiuj|Wklej|Zaznacz wszystko|O Privacy Browser|Menu aplikacji|Zatrzymaj ładowanie|Połączenie szyfrowane|Połączenie nieszyfrowane|Źródło strony',
 pt:'Arquivo|Editar|Exibir|Histórico|Favoritos|Perfis|Ferramentas|Ajuda|Importar favoritos…|Barra de favoritos|Tela cheia|Minimizar|Maximizar|Fechar janela|Desfazer|Refazer|Recortar|Copiar|Colar|Selecionar tudo|Sobre o Privacy Browser|Menu do aplicativo|Parar carregamento|Conexão criptografada|Conexão não criptografada|Código-fonte da página',
 ru:'Файл|Правка|Вид|Журнал|Закладки|Профили|Инструменты|Справка|Импорт закладок…|Панель закладок|Полный экран|Свернуть|Развернуть|Закрыть окно|Отменить|Повторить|Вырезать|Копировать|Вставить|Выбрать всё|О Privacy Browser|Меню приложения|Остановить загрузку|Соединение зашифровано|Соединение не зашифровано|Исходный код',
 uk:'Файл|Зміни|Вигляд|Історія|Закладки|Профілі|Засоби|Довідка|Імпортувати закладки…|Панель закладок|Повний екран|Згорнути|Розгорнути|Закрити вікно|Скасувати|Повторити|Вирізати|Копіювати|Вставити|Вибрати все|Про Privacy Browser|Меню програми|Зупинити завантаження|З’єднання зашифровано|Незашифроване з’єднання|Код сторінки',
 tr:'Dosya|Düzen|Görünüm|Geçmiş|Yer imleri|Profiller|Araçlar|Yardım|Yer imlerini içe aktar…|Yer imleri araç çubuğu|Tam ekran|Küçült|Büyüt|Pencereyi kapat|Geri al|Yinele|Kes|Kopyala|Yapıştır|Tümünü seç|Privacy Browser hakkında|Uygulama menüsü|Yüklemeyi durdur|Şifreli bağlantı|Şifresiz bağlantı|Sayfa kaynağı',
 ja:'ファイル|編集|表示|履歴|ブックマーク|プロファイル|ツール|ヘルプ|ブックマークをインポート…|ブックマークツールバー|全画面表示|最小化|最大化|ウィンドウを閉じる|元に戻す|やり直す|切り取り|コピー|貼り付け|すべて選択|Privacy Browser について|アプリケーションメニュー|読み込みを中止|暗号化された接続|暗号化されていない接続|ページのソース',
 ko:'파일|편집|보기|기록|북마크|프로필|도구|도움말|북마크 가져오기…|북마크 도구 모음|전체 화면|최소화|최대화|창 닫기|실행 취소|다시 실행|잘라내기|복사|붙여넣기|모두 선택|Privacy Browser 정보|응용 프로그램 메뉴|로딩 중지|암호화된 연결|암호화되지 않은 연결|페이지 소스',
 zh:'文件|编辑|查看|历史|书签|配置文件|工具|帮助|导入书签…|书签工具栏|全屏|最小化|最大化|关闭窗口|撤销|重做|剪切|复制|粘贴|全选|关于 Privacy Browser|应用菜单|停止加载|加密连接|未加密连接|查看网页源代码',
 zh_TW:'檔案|編輯|檢視|歷史|書籤|設定檔|工具|說明|匯入書籤…|書籤工具列|全螢幕|最小化|最大化|關閉視窗|復原|重做|剪下|複製|貼上|全選|關於 Privacy Browser|應用程式選單|停止載入|加密連線|未加密連線|檢視網頁原始碼',
 ar:'ملف|تحرير|عرض|السجل|العلامات|الملفات الشخصية|أدوات|مساعدة|استيراد العلامات…|شريط العلامات|ملء الشاشة|تصغير|تكبير|إغلاق النافذة|تراجع|إعادة|قص|نسخ|لصق|تحديد الكل|حول Privacy Browser|قائمة التطبيق|وقف التحميل|اتصال مشفر|اتصال غير مشفر|مصدر الصفحة',
 hi:'फ़ाइल|संपादन|दृश्य|इतिहास|बुकमार्क|प्रोफ़ाइल|उपकरण|सहायता|बुकमार्क आयात करें…|बुकमार्क टूलबार|पूर्ण स्क्रीन|छोटा करें|बड़ा करें|विंडो बंद करें|पूर्ववत|फिर से करें|काटें|कॉपी|चिपकाएँ|सभी चुनें|Privacy Browser के बारे में|ऐप मेनू|लोड रोकें|एन्क्रिप्टेड कनेक्शन|अनएन्क्रिप्टेड कनेक्शन|पेज स्रोत'};
function chromeWords(code){const row=(rows[code]||rows[code.split('_')[0]]||rows.en).split('|');return Object.fromEntries(fields.map((k,i)=>[k,row[i]]));}
module.exports={chromeWords};
const extras={
 de:['Lesezeichen für diese Seite','Passwörter','Videos','Seite wird gesendet …','Seite gesendet','Senden fehlgeschlagen','Seite mit Passwortfeld übersprungen','Seite zu groß','Zuerst eine Webseite öffnen'],
 en:['Bookmark this page','Passwords','Videos','Sending page…','Page sent','Sending failed','Skipped a page containing a password field','Page too large','Open a website first'],
 fr:['Marquer cette page','Mots de passe','Vidéos','Envoi en cours…','Page envoyée','Échec de l’envoi','Page avec mot de passe ignorée','Page trop grande','Ouvrez un site'],
 es:['Añadir marcador','Contraseñas','Vídeos','Enviando…','Página enviada','Error en el envío','Página con contraseña omitida','Página demasiado grande','Abre un sitio'],
 it:['Aggiungi segnalibro','Password','Video','Invio…','Pagina inviata','Invio non riuscito','Pagina con password ignorata','Pagina troppo grande','Apri un sito'],
 nl:['Bladwijzer toevoegen','Wachtwoorden','Video’s','Verzenden…','Pagina verzonden','Verzenden mislukt','Pagina met wachtwoord overgeslagen','Pagina te groot','Open een website'],
 pl:['Dodaj zakładkę','Hasła','Filmy','Wysyłanie…','Wysłano stronę','Nie udało się wysłać','Pominięto stronę z hasłem','Strona jest za duża','Otwórz stronę'],
 pt:['Adicionar favorito','Senhas','Vídeos','Enviando…','Página enviada','Falha no envio','Página com senha ignorada','Página muito grande','Abra um site'],
 tr:['Yer imi ekle','Parolalar','Videolar','Gönderiliyor…','Sayfa gönderildi','Gönderim başarısız','Parola alanı olan sayfa atlandı','Sayfa çok büyük','Bir site açın'],
 ru:['Добавить в закладки','Пароли','Видео','Отправка…','Страница отправлена','Сбой отправки','Страница с паролем пропущена','Страница слишком велика','Откройте сайт'],
 uk:['Додати до закладок','Паролі','Відео','Надсилання…','Сторінку надіслано','Помилка надсилання','Сторінку з паролем пропущено','Сторінка завелика','Відкрийте сайт'],
 ja:['ブックマークに追加','パスワード','動画','送信中…','送信しました','送信失敗','パスワード欄のあるページを除外しました','ページが大きすぎます','サイトを開いてください'],
 ko:['북마크 추가','비밀번호','동영상','보내는 중…','전송 완료','전송 실패','비밀번호 입력란이 있는 페이지 제외','페이지가 너무 큽니다','웹사이트를 여세요'],
 zh:['添加书签','密码','视频','正在发送…','已发送页面','发送失败','已跳过含密码框的页面','页面太大','请先打开网站'],
 zh_TW:['加入書籤','密碼','影片','傳送中…','已傳送頁面','傳送失敗','已略過含密碼欄位的頁面','頁面太大','請先開啟網站'],
 ar:['أضف علامة','كلمات المرور','الفيديو','جارٍ الإرسال…','أُرسلت الصفحة','فشل الإرسال','تخطّي صفحة تحتوي حقل كلمة مرور','الصفحة كبيرة','افتح موقعًا'],
 hi:['बुकमार्क जोड़ें','पासवर्ड','वीडियो','भेजा जा रहा है…','पेज भेजा गया','भेजना विफल','पासवर्ड फ़ील्ड वाला पेज छोड़ा गया','पेज बहुत बड़ा है','पहले वेबसाइट खोलें']};
function extraWords(code){const row=extras[code]||extras[code.split('_')[0]]||extras.en;return Object.fromEntries('bookmarkMenu passwordMenu videoMenu sending sent failed sensitive size page'.split(' ').map((k,i)=>[k,row[i]]));}
module.exports.extraWords=extraWords;
