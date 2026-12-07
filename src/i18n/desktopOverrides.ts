/**
 * BudgetArk - Desktop-only strings
 * File: src/i18n/desktopOverrides.ts
 *
 * The handful of sentences that are wrong on a computer in substance, so
 * swapping "phone" for "computer" (desktopWording.ts) is not enough:
 *
 *  - Forgotten PIN. On a phone, deleting the app erases its data, which is
 *    the way back in. Uninstalling the desktop app deliberately keeps the
 *    data folder, so the instructions name the folder to delete instead.
 *  - Automatic backups. They live in that same folder and survive an
 *    uninstall, so the "deleted if you uninstall" warning is dropped.
 *  - Annual summary. There is no share sheet; the button saves a text file.
 *
 * DESKTOP_EDITS (bottom of the file) swaps or deletes single phrases
 * instead, where the rest of the sentence still holds.
 *
 * Keyed by the full dotted translation key. Every language must supply
 * every key (the type enforces it), and the test checks each key exists in
 * the English tree with the same placeholders.
 *
 * The folder paths are the ones the desktop shell uses (productName
 * "BudgetArk" in desktop/package.json) - change them together.
 */

import type { SupportedLanguage } from "./pickLanguage";

export type DesktopOverrideKey =
  | "bridge.reports.annual.share.button"
  | "bridge.reports.annual.share.a11y"
  | "bridge.reports.annual.share.note"
  | "modals.guard.backup.caution"
  | "modals.guard.lock.privacyNote"
  | "modals.guard.lock.results.on.message"
  | "modals.guard.lock.gate.forgotMessage";

const DATA_FOLDER_WINDOWS = "%APPDATA%\\BudgetArk";
const DATA_FOLDER_LINUX = "~/.config/BudgetArk";

export const DESKTOP_OVERRIDES: Readonly<
  Record<SupportedLanguage, Readonly<Record<DesktopOverrideKey, string>>>
> = {
  en: {
    "bridge.reports.annual.share.button": "Save summary",
    "bridge.reports.annual.share.a11y": "Save annual summary as a text file",
    "bridge.reports.annual.share.note":
      "Saves a text file with totals and percentages only - no names or details.",
    "modals.guard.backup.caution":
      "These backups are encrypted like everything else and never leave this computer, and they can't be read on another device. For moving to another device or an off-device copy, use Export.",
    "modals.guard.lock.privacyNote":
      "Your PIN stays on this computer - it's never backed up, exported, or synced to your partner. If you forget it, you'll need to erase BudgetArk's data on this computer and restore from a backup.",
    "modals.guard.lock.results.on.message":
      "BudgetArk will ask for your PIN when it opens. Your PIN stays on this computer only - if you forget it, you'll need to erase BudgetArk's data on this computer and restore from a backup.",
    "modals.guard.lock.gate.forgotMessage": `Your PIN is stored only on this computer and can't be recovered or reset from here.\n\nTo use BudgetArk again, close it and delete its data folder: ${DATA_FOLDER_WINDOWS} on Windows, ${DATA_FOLDER_LINUX} on Linux. That erases the data on this computer, so afterwards restore from a backup file.`,
  },
  de: {
    "bridge.reports.annual.share.button": "Zusammenfassung speichern",
    "bridge.reports.annual.share.a11y": "Jahreszusammenfassung als Textdatei speichern",
    "bridge.reports.annual.share.note":
      "Speichert eine Textdatei nur mit Summen und Prozentwerten - keine Namen oder Details.",
    "modals.guard.backup.caution":
      "Diese Sicherungen sind wie alles andere verschlüsselt und verlassen nie diesen Computer; auf einem anderen Gerät lassen sie sich nicht lesen. Für einen Gerätewechsel oder eine Kopie außerhalb des Geräts nutze den Export.",
    "modals.guard.lock.privacyNote":
      "Deine PIN bleibt auf diesem Computer - sie wird nie gesichert, exportiert oder mit deinem Partner synchronisiert. Wenn du sie vergisst, musst du die BudgetArk-Daten auf diesem Computer löschen und aus einer Sicherung wiederherstellen.",
    "modals.guard.lock.results.on.message":
      "BudgetArk fragt beim Öffnen nach deiner PIN. Deine PIN bleibt nur auf diesem Computer - wenn du sie vergisst, musst du die BudgetArk-Daten auf diesem Computer löschen und aus einer Sicherung wiederherstellen.",
    "modals.guard.lock.gate.forgotMessage": `Deine PIN ist nur auf diesem Computer gespeichert und kann von hier aus weder wiederhergestellt noch zurückgesetzt werden.\n\nUm BudgetArk wieder zu nutzen, beende die App und lösche ihren Datenordner: ${DATA_FOLDER_WINDOWS} unter Windows, ${DATA_FOLDER_LINUX} unter Linux. Das löscht die Daten auf diesem Computer - stelle sie danach aus einer Sicherungsdatei wieder her.`,
  },
  ru: {
    "bridge.reports.annual.share.button": "Сохранить сводку",
    "bridge.reports.annual.share.a11y": "Сохранить годовую сводку в текстовый файл",
    "bridge.reports.annual.share.note":
      "Сохраняется текстовый файл только с итогами и процентами - без названий и деталей.",
    "modals.guard.backup.caution":
      "Эти копии зашифрованы, как и всё остальное, и никогда не покидают этот компьютер; прочитать их на другом устройстве нельзя. Для переезда на другое устройство или копии вне устройства используй экспорт.",
    "modals.guard.lock.privacyNote":
      "PIN остаётся на этом компьютере - он никогда не попадает в копии, экспорт или синхронизацию с партнёром. Если забудешь его, придётся стереть данные BudgetArk на этом компьютере и восстановить их из копии.",
    "modals.guard.lock.results.on.message":
      "BudgetArk будет запрашивать PIN при открытии. PIN хранится только на этом компьютере - если забудешь его, придётся стереть данные BudgetArk на этом компьютере и восстановить их из копии.",
    "modals.guard.lock.gate.forgotMessage": `PIN хранится только на этом компьютере: восстановить или сбросить его отсюда нельзя.\n\nЧтобы снова пользоваться BudgetArk, закрой приложение и удали его папку с данными: ${DATA_FOLDER_WINDOWS} в Windows, ${DATA_FOLDER_LINUX} в Linux. Это сотрёт данные на этом компьютере, поэтому потом восстанови их из файла копии.`,
  },
  uk: {
    "bridge.reports.annual.share.button": "Зберегти підсумок",
    "bridge.reports.annual.share.a11y": "Зберегти річний підсумок у текстовий файл",
    "bridge.reports.annual.share.note":
      "Зберігається текстовий файл лише з підсумками та відсотками - без назв і деталей.",
    "modals.guard.backup.caution":
      "Ці копії зашифровані, як і все інше, і ніколи не покидають цей комп'ютер; прочитати їх на іншому пристрої не можна. Для переходу на інший пристрій або копії поза пристроєм скористайся експортом.",
    "modals.guard.lock.privacyNote":
      "PIN залишається на цьому комп'ютері - він ніколи не потрапляє в копії, експорт чи синхронізацію з партнером. Якщо забудеш його, доведеться стерти дані BudgetArk на цьому комп'ютері й відновити їх із копії.",
    "modals.guard.lock.results.on.message":
      "BudgetArk запитуватиме PIN під час відкриття. PIN зберігається лише на цьому комп'ютері - якщо забудеш його, доведеться стерти дані BudgetArk на цьому комп'ютері й відновити їх із копії.",
    "modals.guard.lock.gate.forgotMessage": `PIN зберігається лише на цьому комп'ютері: відновити чи скинути його звідси неможливо.\n\nЩоб знову користуватися BudgetArk, закрий застосунок і видали його теку з даними: ${DATA_FOLDER_WINDOWS} у Windows, ${DATA_FOLDER_LINUX} у Linux. Це зітре дані на цьому комп'ютері, тож потім віднови їх із файлу копії.`,
  },
  sv: {
    "bridge.reports.annual.share.button": "Spara sammanfattning",
    "bridge.reports.annual.share.a11y": "Spara årssammanfattning som textfil",
    "bridge.reports.annual.share.note":
      "Sparar en textfil med bara summor och procent - inga namn eller detaljer.",
    "modals.guard.backup.caution":
      "Säkerhetskopiorna är krypterade som allt annat och lämnar aldrig den här datorn, och de kan inte läsas på en annan enhet. Använd Exportera när du byter enhet eller vill ha en kopia utanför enheten.",
    "modals.guard.lock.privacyNote":
      "Din PIN-kod stannar på den här datorn - den säkerhetskopieras, exporteras eller synkas aldrig till din partner. Glömmer du den måste du radera BudgetArks data på den här datorn och återställa från en säkerhetskopia.",
    "modals.guard.lock.results.on.message":
      "BudgetArk frågar efter din PIN-kod när appen öppnas. PIN-koden stannar bara på den här datorn - glömmer du den måste du radera BudgetArks data på den här datorn och återställa från en säkerhetskopia.",
    "modals.guard.lock.gate.forgotMessage": `Din PIN-kod lagras bara på den här datorn och kan inte återskapas eller nollställas härifrån.\n\nFör att använda BudgetArk igen, stäng appen och ta bort dess datamapp: ${DATA_FOLDER_WINDOWS} i Windows, ${DATA_FOLDER_LINUX} i Linux. Det raderar datan på den här datorn, så återställ sedan från en säkerhetskopia.`,
  },
  nb: {
    "bridge.reports.annual.share.button": "Lagre sammendrag",
    "bridge.reports.annual.share.a11y": "Lagre årssammendrag som tekstfil",
    "bridge.reports.annual.share.note":
      "Lagrer en tekstfil med bare summer og prosenter - ingen navn eller detaljer.",
    "modals.guard.backup.caution":
      "Sikkerhetskopiene er kryptert som alt annet og forlater aldri denne datamaskinen, og de kan ikke leses på en annen enhet. Bruk Eksporter når du bytter enhet eller vil ha en kopi utenfor enheten.",
    "modals.guard.lock.privacyNote":
      "PIN-koden din blir på denne datamaskinen - den blir aldri sikkerhetskopiert, eksportert eller synket til partneren din. Glemmer du den, må du slette BudgetArk-dataene på denne datamaskinen og gjenopprette fra en sikkerhetskopi.",
    "modals.guard.lock.results.on.message":
      "BudgetArk ber om PIN-koden din når appen åpnes. PIN-koden blir bare på denne datamaskinen - glemmer du den, må du slette BudgetArk-dataene på denne datamaskinen og gjenopprette fra en sikkerhetskopi.",
    "modals.guard.lock.gate.forgotMessage": `PIN-koden din lagres bare på denne datamaskinen og kan ikke gjenopprettes eller nullstilles herfra.\n\nFor å bruke BudgetArk igjen må du lukke appen og slette datamappen: ${DATA_FOLDER_WINDOWS} i Windows, ${DATA_FOLDER_LINUX} i Linux. Det sletter dataene på denne datamaskinen, så gjenopprett deretter fra en sikkerhetskopifil.`,
  },
};

/**
 * Phrases replaced (or, with "", deleted) on desktop where the rest of the
 * sentence still holds, as [phone text, desktop text] pairs:
 *
 *  - Reminders. The desktop app cannot send them (it can only notify while
 *    open - see platform/reminderSupport.ts), so nothing may promise them,
 *    nor the home-screen widget.
 *  - Receipts. The shell denies the camera, so photos are picked from a
 *    file, not snapped.
 *  - Tips. There is no app store; the desktop sheet opens Cash App or
 *    Venmo in the browser (platform/web/supportLinks.ts).
 *  - Long-press. A mouse does it by holding the button down.
 *
 * Each phone text is an exact substring of that language's phone string;
 * the test fails if one stops matching, so a reworded phone sentence cannot
 * quietly bring the phone wording back on desktop. Languages whose own
 * wording already fits a mouse (German "gedrückt halten") have no entry.
 */
export const DESKTOP_EDITS: Readonly<
  Record<SupportedLanguage, Readonly<Record<string, readonly (readonly [string, string])[]>>>
> = {
  en: {
    // A computer may be wired; partner sync works over any home network.
    "modals.guard.pairing.subtitle": [["same WiFi network", "same network (WiFi or wired)"]],
    "profile.connections.partnerSync.pairSubtext": [["over WiFi", "over your home network"]],
    "data.coachmarks.DebtTracker.steps.debts-keepalive.detail": [
      [
        ", and a gentle notification nudges you - it never shows the card's name or any amount on your lock screen",
        "",
      ],
    ],
    "data.coachmarks.Profile.steps.profile-extras.detail": [
      [
        "Tracking Reminders are opt-in nudges - a check-in when you haven't logged spending in a while and a fresh-month planning reminder - scheduled entirely on your phone with nothing sensitive on the lock screen. ",
        "",
      ],
    ],
    "data.coachmarks.Profile.steps.profile-extras.body": [
      [
        "turn on gentle tracking reminders, ",
        "",
      ],
    ],
    "data.coachmarks.Budget.steps.budget-receipts.detail": [
      [
        "Snap or pick up to three",
        "Pick up to three",
      ],
    ],
    "data.spotlights.receipt-photos.blurb": [
      [
        "Snap up to three receipt photos onto any entry",
        "Add up to three receipt photos to any entry",
      ],
    ],
    "data.spotlights.languages.guide.step3": [
      [
        " Check-in reminders and the home-screen widget follow too.",
        "",
      ],
    ],
    "data.spotlights.tip-jar.blurb": [
      [
        "handled entirely by the app store",
        "paid through Cash App or Venmo in your browser",
      ],
    ],
    "data.spotlights.tip-jar.guide.step2": [
      [
        "Pick an amount; the app store handles the payment.",
        "Pick Cash App or Venmo; the payment happens in your browser.",
      ],
    ],
    "budget.spending.buckets.reassignHint": [
      [
        "Long-press a category",
        "Click and hold a category",
      ],
    ],
  },
  de: {
    // A computer may be wired; partner sync works over any home network.
    "modals.guard.pairing.subtitle": [["im selben WLAN", "im selben Netzwerk (WLAN oder Kabel)"]],
    "profile.connections.partnerSync.pairSubtext": [["über WLAN", "über dein Heimnetz"]],
    "data.coachmarks.DebtTracker.steps.debts-keepalive.detail": [
      [
        ", und eine dezente Benachrichtigung stupst dich an - auf dem Sperrbildschirm erscheinen nie Kartenname oder Betrag",
        "",
      ],
    ],
    "data.coachmarks.Profile.steps.profile-extras.detail": [
      [
        "Erinnerungen sind freiwillige Anstupser - ein Check-in, wenn du länger keine Ausgaben gebucht hast, und eine Planungserinnerung zum Monatsstart - komplett auf deinem Handy geplant, ohne etwas Sensibles auf dem Sperrbildschirm. ",
        "",
      ],
    ],
    "data.coachmarks.Profile.steps.profile-extras.body": [
      [
        "sanfte Erinnerungen einschalten, ",
        "",
      ],
    ],
    "data.coachmarks.Budget.steps.budget-receipts.detail": [
      [
        "Knipse oder wähle bis zu drei",
        "Wähle bis zu drei",
      ],
    ],
    "data.spotlights.receipt-photos.blurb": [
      [
        "Knips bis zu drei Belegfotos",
        "Häng bis zu drei Belegfotos",
      ],
    ],
    "data.spotlights.languages.guide.step3": [
      [
        " Check-in-Erinnerungen und das Widget auf dem Startbildschirm ziehen mit.",
        "",
      ],
    ],
    "data.spotlights.tip-jar.blurb": [
      [
        "komplett über den App-Store abgewickelt",
        "bezahlt über Cash App oder Venmo in deinem Browser",
      ],
    ],
    "data.spotlights.tip-jar.guide.step2": [
      [
        "Wähl einen Betrag; die Zahlung läuft über den App-Store.",
        "Wähl Cash App oder Venmo; die Zahlung läuft in deinem Browser.",
      ],
    ],
  },
  ru: {
    // A computer may be wired; partner sync works over any home network.
    "modals.guard.pairing.subtitle": [["в одной сети Wi-Fi", "в одной сети (Wi-Fi или кабель)"]],
    "profile.connections.partnerSync.pairSubtext": [["по Wi-Fi", "по домашней сети"]],
    "data.coachmarks.DebtTracker.steps.debts-keepalive.detail": [
      [
        ", а мягкое уведомление подтолкнёт - оно никогда не показывает название карты или сумму на экране блокировки",
        "",
      ],
    ],
    "data.coachmarks.Profile.steps.profile-extras.detail": [
      [
        "Напоминания о записях - подсказки по желанию: проверка, если ты давно не записывал траты, и напоминание о планировании в новом месяце - планируются полностью на твоём телефоне, без ничего чувствительного на экране блокировки. ",
        "",
      ],
    ],
    "data.coachmarks.Profile.steps.profile-extras.body": [
      [
        "включить мягкие напоминания о записях, ",
        "",
      ],
    ],
    "data.coachmarks.Budget.steps.budget-receipts.detail": [
      [
        "Сними или выбери до трёх",
        "Выбери до трёх",
      ],
    ],
    "data.spotlights.receipt-photos.blurb": [
      [
        "Сфотографируй до трёх чеков",
        "Прикрепи до трёх фото чеков",
      ],
    ],
    "data.spotlights.languages.guide.step3": [
      [
        " Напоминания об учёте и виджет на домашнем экране тоже.",
        "",
      ],
    ],
    "data.spotlights.tip-jar.blurb": [
      [
        "полностью через магазин приложений",
        "через Cash App или Venmo в браузере",
      ],
    ],
    "data.spotlights.tip-jar.guide.step2": [
      [
        "Выбери сумму; оплату проводит магазин приложений.",
        "Выбери Cash App или Venmo; оплата проходит в браузере.",
      ],
    ],
  },
  uk: {
    // A computer may be wired; partner sync works over any home network.
    "modals.guard.pairing.subtitle": [["в одній мережі Wi-Fi", "в одній мережі (Wi-Fi або кабель)"]],
    "profile.connections.partnerSync.pairSubtext": [["через Wi-Fi", "через домашню мережу"]],
    "data.coachmarks.DebtTracker.steps.debts-keepalive.detail": [
      [
        ", а м'яке сповіщення підштовхне - воно ніколи не показує назву картки чи суму на екрані блокування",
        "",
      ],
    ],
    "data.coachmarks.Profile.steps.profile-extras.detail": [
      [
        "Нагадування про записи - підказки за бажанням: перевірка, якщо ти давно не записував витрати, і нагадування про планування в новому місяці - плануються повністю на твоєму телефоні, без нічого чутливого на екрані блокування. ",
        "",
      ],
    ],
    "data.coachmarks.Profile.steps.profile-extras.body": [
      [
        "увімкнути м'які нагадування про записи, ",
        "",
      ],
    ],
    "data.coachmarks.Budget.steps.budget-receipts.detail": [
      [
        "Зніми або вибери до трьох",
        "Вибери до трьох",
      ],
    ],
    "data.spotlights.receipt-photos.blurb": [
      [
        "Сфотографуй до трьох чеків",
        "Прикріпи до трьох фото чеків",
      ],
    ],
    "data.spotlights.languages.guide.step3": [
      [
        " Нагадування про облік і віджет на головному екрані теж.",
        "",
      ],
    ],
    "data.spotlights.tip-jar.blurb": [
      [
        "повністю через магазин застосунків",
        "через Cash App або Venmo у браузері",
      ],
    ],
    "data.spotlights.tip-jar.guide.step2": [
      [
        "Обери суму; оплату проводить магазин застосунків.",
        "Обери Cash App або Venmo; оплата відбувається в браузері.",
      ],
    ],
  },
  sv: {
    // A computer may be wired; partner sync works over any home network.
    "modals.guard.pairing.subtitle": [["på samma wifi-nätverk", "på samma nätverk (wifi eller kabel)"]],
    "profile.connections.partnerSync.pairSubtext": [["över wifi", "över hemnätverket"]],
    "data.coachmarks.DebtTracker.steps.debts-keepalive.detail": [
      [
        ", och en diskret avisering puffar dig - den visar aldrig kortets namn eller något belopp på låsskärmen",
        "",
      ],
    ],
    "data.coachmarks.Profile.steps.profile-extras.detail": [
      [
        "Loggpåminnelser är frivilliga puffar - en avstämning när du inte loggat utgifter på ett tag och en planeringspåminnelse vid ny månad - schemalagda helt på din telefon utan något känsligt på låsskärmen. ",
        "",
      ],
    ],
    "data.coachmarks.Profile.steps.profile-extras.body": [
      [
        "slå på milda loggpåminnelser, ",
        "",
      ],
    ],
    "data.coachmarks.Budget.steps.budget-receipts.detail": [
      [
        "Fota eller välj upp till tre",
        "Välj upp till tre",
      ],
    ],
    "data.spotlights.receipt-photos.blurb": [
      [
        "Fota upp till tre kvitton till valfri post",
        "Lägg till upp till tre kvittofoton på valfri post",
      ],
    ],
    "data.spotlights.languages.guide.step3": [
      [
        " Loggpåminnelserna och widgeten på hemskärmen följer med.",
        "",
      ],
    ],
    "data.spotlights.tip-jar.blurb": [
      [
        "hanteras helt av appbutiken",
        "betalas via Cash App eller Venmo i din webbläsare",
      ],
    ],
    "data.spotlights.tip-jar.guide.step2": [
      [
        "Välj ett belopp; appbutiken sköter betalningen.",
        "Välj Cash App eller Venmo; betalningen sker i din webbläsare.",
      ],
    ],
  },
  nb: {
    // A computer may be wired; partner sync works over any home network.
    "modals.guard.pairing.subtitle": [["på samme wifi-nettverk", "på samme nettverk (wifi eller kabel)"]],
    "profile.connections.partnerSync.pairSubtext": [["over wifi", "over hjemmenettet"]],
    "data.coachmarks.DebtTracker.steps.debts-keepalive.detail": [
      [
        ", og et diskret varsel gir deg et lite puff - det viser aldri kortets navn eller noe beløp på låseskjermen",
        "",
      ],
    ],
    "data.coachmarks.Profile.steps.profile-extras.detail": [
      [
        "Loggpåminnelser er valgfrie puff - en avstemming når du ikke har logget forbruk på en stund og en planleggingspåminnelse ved ny måned - planlagt helt på telefonen din uten noe sensitivt på låseskjermen. ",
        "",
      ],
    ],
    "data.coachmarks.Profile.steps.profile-extras.body": [
      [
        "slå på milde loggpåminnelser, ",
        "",
      ],
    ],
    "data.coachmarks.Budget.steps.budget-receipts.detail": [
      [
        "Ta eller velg opptil tre",
        "Velg opptil tre",
      ],
    ],
    "data.spotlights.receipt-photos.blurb": [
      [
        "Knips opptil tre kvitteringsbilder",
        "Legg til opptil tre kvitteringsbilder",
      ],
    ],
    "data.spotlights.languages.guide.step3": [
      [
        " Loggpåminnelser og widgeten på hjemskjermen følger etter.",
        "",
      ],
    ],
    "data.spotlights.tip-jar.blurb": [
      [
        "håndtert helt av appbutikken",
        "betalt via Cash App eller Venmo i nettleseren din",
      ],
    ],
    "data.spotlights.tip-jar.guide.step2": [
      [
        "Velg et beløp; appbutikken håndterer betalingen.",
        "Velg Cash App eller Venmo; betalingen skjer i nettleseren din.",
      ],
    ],
  },
};
