# Classroom Hindi strings — machine draft

> **Machine draft — needs native review.** Conversational Hindi (hi-IN) draft only; not approved for release. Please have a native Hindi speaker review tone, school terminology, gender/inclusive phrasing, and technical wording.

- Source: `packages/i18n/src/locales/en.ts`.
- Scope: every `common.*` and `classroom.*` key in the English table (183 keys).
- Placeholder rule: preserve all placeholders exactly (for example `{name}`, `{n}`, `{pass}`, `{left}`, `{uri}`). UI technical terms such as `level`, `quiz`, `lesson`, `URI`, `JSON`, `Ed25519`, and engine names may remain in English where that is clearer to learners.
- Number formatting: UI numbers should use `hi-IN` formatting (Indian digits/grouping) at runtime; don't replace placeholder tokens with literal digits in translations.

| Key | English source | Hindi draft (hi-IN) |
|---|---|---|
| `common.loading` | Loading… | लोड हो रहा है… |
| `common.teacherRequired` | Teacher role required. | टीचर का रोल होना ज़रूरी है। |
| `common.enrolled` | Enrolled | शामिल हुए |
| `common.enroll` | Enroll | कोर्स में शामिल हों |
| `common.play` | Play | चलाएँ |
| `common.resume` | Resume | आगे जारी रखें |
| `common.published` | published | प्रकाशित |
| `common.lessonsBadge` | {n} lessons | {n} lessons |
| `common.enrollToPlay` | enroll to play | शुरू करने के लिए कोर्स में शामिल हों |
| `classroom.brand` | Saitory Classroom | Saitory Classroom |
| `classroom.nav.myLearning` | My learning | मेरी पढ़ाई |
| `classroom.nav.catalog` | Catalog | कोर्स की सूची |
| `classroom.nav.review` | Review | दोहराएँ |
| `classroom.nav.teacher` | Teacher | टीचर |
| `classroom.nav.bookToCourse` | Book→Course | किताब → कोर्स |
| `classroom.nav.minor` |  · minor |  · नाबालिग |
| `classroom.nav.logOut` | Log out | लॉग आउट |
| `classroom.nav.signIn` | Sign in | साइन इन |
| `classroom.landing.h1` | Learn with Saitory | Saitory के साथ सीखें |
| `classroom.landing.sub` | Courses built by teachers — presenter-led video lessons with chapters and quizzes. | टीचर्स के बनाए कोर्स — वीडियो lessons, chapters और quizzes के साथ। |
| `classroom.landing.cta` | Sign in or create account | साइन इन करें या अकाउंट बनाएँ |
| `classroom.auth.signIn` | Sign in | साइन इन |
| `classroom.auth.createAccount` | Create account — adults only (18+) | अकाउंट बनाएँ — सिर्फ़ 18 साल या उससे ज़्यादा उम्र के लिए |
| `classroom.auth.loginTab` | Login | लॉग इन |
| `classroom.auth.registerTab` | Register | रजिस्टर करें |
| `classroom.auth.emailPh` | Email | ईमेल |
| `classroom.auth.displayNamePh` | Display name | दिखाने वाला नाम |
| `classroom.auth.birthYearPh` | Birth year (required) | जन्म का साल (ज़रूरी) |
| `classroom.auth.birthMonthPh` | Birth month 1-12 (opt) | जन्म का महीना 1–12 (वैकल्पिक) |
| `classroom.auth.student` | Student (18+) | स्टूडेंट (18+) |
| `classroom.auth.passwordPh` | Password | पासवर्ड |
| `classroom.auth.registerBtn` | Register | रजिस्टर करें |
| `classroom.auth.createdLogin` | Account created — now log in. | अकाउंट बन गया — अब लॉग इन करें। |
| `classroom.auth.continueGoogle` | Continue with Google | Google से आगे बढ़ें |
| `classroom.auth.continueApple` | Continue with Apple | Apple से आगे बढ़ें |
| `classroom.space.run` | Run | चलाएँ |
| `classroom.space.runTests` | Run tests | टेस्ट चलाएँ |
| `classroom.space.save` | Save | सेव करें |
| `classroom.space.specPh` | Autotest spec (JS — call report([{name,pass}])) | Autotest spec (JS — call report([{name,pass}])) — तकनीकी फ़ील्ड |
| `classroom.space.saveSpec` | Save spec | स्पेक सेव करें |
| `classroom.space.saved` | Saved. | सेव हो गया। |
| `classroom.space.textPh` | Write your draft here — '#' starts a section | यहाँ अपना ड्राफ़्ट लिखें — '#' से नया सेक्शन शुरू होता है |
| `classroom.space.doctor` | Script doctor | स्क्रिप्ट जाँच |
| `classroom.space.aiConsentNeeded` | AI calls need your ai_usage consent (adults only). | AI इस्तेमाल करने के लिए ai_usage की सहमति ज़रूरी है (सिर्फ़ वयस्कों के लिए)। |
| `classroom.space.aiConsent` | Consent | सहमति दें |
| `classroom.space.aiPh` | Prompt… | Prompt… |
| `classroom.space.aiSend` | Send | भेजें |
| `classroom.space.aiBudget` | Class budget left: {left} ACU | क्लास का बचा बजट: {left} ACU |
| `classroom.space3d.urlPh` | glTF/GLB/VRM URL | glTF/GLB/VRM URL |
| `classroom.space3d.load` | Load model | मॉडल लोड करें |
| `classroom.space3d.loaded` | Model loaded. | मॉडल लोड हो गया। |
| `classroom.space3d.badModel` | Could not load that model. | मॉडल लोड नहीं हो पाया। |
| `classroom.space3d.export` | Export .glb | .glb एक्सपोर्ट करें |
| `classroom.space3d.exportFail` | Export failed. | एक्सपोर्ट नहीं हो पाया। |
| `classroom.space3d.whiteboard` | Whiteboard | व्हाइटबोर्ड |
| `classroom.engine.hint` | Engine work happens in your own Unity/Unreal/Godot install. This card links the space to an engine:// URI and shows the status a divo-engine/v1 client reports. | Engine का काम अपने Unity/Unreal/Godot install में करें। यह कार्ड space को engine:// URI से जोड़ता है और divo-engine/v1 client का status दिखाता है। |
| `classroom.engine.uri` | Linked URI | लिंक किया गया URI |
| `classroom.engine.status` | Status | स्टेटस |
| `classroom.engine.link` | Link | लिंक करें |
| `classroom.catalog.title` | Catalog | कोर्स की सूची |
| `classroom.catalog.allRegions` | All regions | All regions |
| `classroom.catalog.none` | No published courses yet. | अभी कोई कोर्स प्रकाशित नहीं हुआ है। |
| `classroom.course.updatedOld` | updated over 45 days ago | 45 दिन से पहले अपडेट हुआ |
| `classroom.course.glossary` | Glossary | शब्दावली |
| `classroom.player.videoPkg` | video package: {uri} | वीडियो पैकेज: {uri} |
| `classroom.player.videoPlaceholder` | video placeholder | वीडियो की जगह |
| `classroom.player.weightFmt` | Lesson weight ≈ {mb} MB | Lesson का साइज़ लगभग {mb} MB |
| `classroom.player.audioOnly` | Audio only | सिर्फ़ ऑडियो |
| `classroom.player.videoMode` | Video | वीडियो |
| `classroom.player.saveOffline` | Save offline | ऑफ़लाइन सेव करें |
| `classroom.player.savedOffline` | Saved for offline | ऑफ़लाइन इस्तेमाल के लिए सेव हो गया |
| `classroom.player.resumeAt` | Resume at {t} | {t} से फिर शुरू करें |
| `classroom.player.chapters` | Chapters | Chapters |
| `classroom.player.markWatched` | Mark watched | देख लिया मार्क करें |
| `classroom.player.quizH` | Quiz ({n} questions, pass {pass}%) | Quiz ({n} सवाल, पास होने के लिए {pass}%) |
| `classroom.cert.title` | Course certificate | कोर्स सर्टिफिकेट |
| `classroom.cert.valid` | Valid signature | सही signature |
| `classroom.cert.invalid` | Invalid signature | गलत signature |
| `classroom.cert.issued` | issued {d} | {d} को जारी हुआ |
| `classroom.cert.lessons` | {n} lessons completed | {n} lessons पूरे हुए |
| `classroom.cert.key` | key {id} | key {id} |
| `classroom.player.submit` | Submit answers | जवाब जमा करें |
| `classroom.player.passed` | Passed ✓ | पास ✓ |
| `classroom.player.notPassed` | Not passed | पास नहीं हुए |
| `classroom.player.score` | Score: {p}% | स्कोर: {p}% |
| `classroom.player.backToCourse` | Back to course | कोर्स पर वापस जाएँ |
| `classroom.dash.hi` | Hi, {name} | नमस्ते, {name} |
| `classroom.dash.level` | Level {level} · {xp} XP | Level {level} · {xp} XP |
| `classroom.dash.streak` | Streak {cur}d (best {best}) | लगातार {cur} दिन (सबसे अच्छा {best}) |
| `classroom.dash.cardsDue` | {n} cards due | {n} कार्ड दोहराने हैं |
| `classroom.dash.quests` | Quests | क्वेस्ट |
| `classroom.dash.myCourses` | My courses | मेरे कोर्स |
| `classroom.dash.lessonsFmt` | {done}/{total} lessons | {done}/{total} lessons |
| `classroom.dash.resumeFmt` |  · resume {t} |  · {t} से जारी रखें |
| `classroom.dash.noEnroll` | No enrollments yet —  | अभी किसी कोर्स में शामिल नहीं हुए —  |
| `classroom.dash.browseCatalog` | browse the catalog | कोर्स की सूची देखें |
| `classroom.dash.badges` | Badges | बैज |
| `classroom.review.h` | Review ({n} due) | दोहराने के लिए ({n}) |
| `classroom.review.caughtUp` | All caught up ✓ | सब दोहरा लिया ✓ |
| `classroom.review.reviewedFmt` | — {n} reviewed | — {n} दोहराए |
| `classroom.review.cardFmt` | Card {i}/{n} · lesson {lesson} | कार्ड {i}/{n} · lesson {lesson} |
| `classroom.review.recall` | Recall this lesson's key point | इस lesson की ज़रूरी बात याद करें |
| `classroom.review.again` | Again | फिर से |
| `classroom.review.hard` | Hard | मुश्किल |
| `classroom.review.good` | Good | अच्छा |
| `classroom.review.easy` | Easy | आसान |
| `classroom.teacher.h1` | Teacher dashboard | टीचर डैशबोर्ड |
| `classroom.teacher.publishedN` | {n} published | {n} प्रकाशित |
| `classroom.teacher.draftsN` | {n} drafts | {n} ड्राफ़्ट |
| `classroom.teacher.colCourse` | Course | कोर्स |
| `classroom.teacher.colStatus` | Status | स्टेटस |
| `classroom.teacher.colLessons` | Lessons | Lessons |
| `classroom.teacher.colEnrolled` | Enrolled | शामिल हुए |
| `classroom.teacher.colPresenter` | Presenter | प्रेज़ेंटर |
| `classroom.catalog.boardPh` | Board / program | बोर्ड / प्रोग्राम |
| `classroom.catalog.examPh` | Exam | परीक्षा |
| `classroom.teacher.newCourse` | New course | नया कोर्स |
| `classroom.teacher.titlePh` | Title | शीर्षक |
| `classroom.teacher.descPh` | Description | विवरण |
| `classroom.teacher.createDraft` | Create draft | ड्राफ़्ट बनाएँ |
| `classroom.teacher.publishCourse` | Publish course | कोर्स प्रकाशित करें |
| `classroom.teacher.courseIdPh` | Course id | कोर्स ID |
| `classroom.teacher.lessonsJsonPh` | Lessons JSON example (JSON array with title, durationSec, packageUri fields) | Lessons JSON का उदाहरण (title, durationSec और packageUri फ़ील्ड वाला JSON array) |
| `classroom.teacher.publish` | Publish | प्रकाशित करें |
| `classroom.teacher.uploadPkg` | Upload signed lesson package | साइन किया हुआ lesson पैकेज अपलोड करें |
| `classroom.teacher.lessonIdPh` | Lesson id | Lesson ID |
| `classroom.teacher.pkgUriPh` | Package URI | पैकेज URI |
| `classroom.teacher.manifestPh` | Manifest JSON | Manifest JSON |
| `classroom.teacher.keyIdPh` | keyId | keyId |
| `classroom.teacher.sigPh` | Ed25519 signature (hex) | Ed25519 signature (hex) |
| `classroom.teacher.upload` | Upload | अपलोड करें |
| `classroom.books.h1` | Book → Course wizard | किताब → कोर्स विज़ार्ड |
| `classroom.books.modelCard` | 0 · Author's model (optional — real LLM under your key) | 0 · लेखक का मॉडल (वैकल्पिक — आपकी key वाला असली LLM) |
| `classroom.books.modelHint` | Key is referenced by env-var name, never stored. Consent is required before any book text is sent to the endpoint. | Key सिर्फ़ env-var के नाम से रेफ़र होती है, सेव नहीं की जाती। किसी endpoint पर किताब का टेक्स्ट भेजने से पहले सहमति ज़रूरी है। |
| `classroom.books.endpointPh` | Endpoint (http(s)://…/v1) | Endpoint (http(s)://…/v1) |
| `classroom.books.modelPh` | Model name | मॉडल का नाम |
| `classroom.books.keyEnvPh` | SAITORY_… env var name | SAITORY_… env var का नाम |
| `classroom.books.maxCallsPh` | Max calls/run | हर run में ज़्यादा से ज़्यादा calls |
| `classroom.books.maxCharsPh` | Max chars/run | हर run में ज़्यादा से ज़्यादा characters |
| `classroom.books.consentLabel` | I consent to sending book text to this endpoint | मैं इस endpoint पर किताब का टेक्स्ट भेजने की सहमति देता/देती हूँ |
| `classroom.books.saveModel` | Save model | मॉडल सेव करें |
| `classroom.books.keyPresent` | key present | key मौजूद है |
| `classroom.books.keyMissing` | key missing in env | env में key नहीं है |
| `classroom.books.consentGranted` | consent granted | सहमति मिल गई |
| `classroom.books.noConsent` | no consent — pipeline will refuse | सहमति नहीं है — pipeline आगे नहीं चलेगी |
| `classroom.books.topicCard` | 1 · Topic package (for third-party books) | 1 · टॉपिक पैकेज (दूसरों की किताबों के लिए) |
| `classroom.books.topicPh` | Topic title | टॉपिक का नाम |
| `classroom.books.createTopic` | Create topic | टॉपिक बनाएँ |
| `classroom.books.uploadCard` | 2 · Upload book | 2 · किताब अपलोड करें |
| `classroom.books.titlePh` | Title | शीर्षक |
| `classroom.books.noTopic` | no topic | कोई टॉपिक नहीं |
| `classroom.books.upload` | Upload | अपलोड करें |
| `classroom.books.chapterCard` | 3 · Add chapter + run pipeline | 3 · चैप्टर जोड़ें + pipeline चलाएँ |
| `classroom.books.chTitlePh` | Chapter title | चैप्टर का नाम |
| `classroom.books.chTextPh` | Chapter text (synthetic/dev) | चैप्टर का टेक्स्ट (सिर्फ़ synthetic/dev) |
| `classroom.books.addChapter` | Add chapter | चैप्टर जोड़ें |
| `classroom.books.runPipeline` | Run clean-room pipeline | clean-room pipeline चलाएँ |
| `classroom.books.unitsGates` | Book units & gates | किताब के हिस्से और gates |
| `classroom.books.gateBadge` | gate {v} (ngram {score}) | gate {v} (ngram {score}) |
| `classroom.books.approve` | Approve | मंज़ूर करें |
| `classroom.books.assembleH` | 4 · Assemble course | 4 · कोर्स तैयार करें |
| `classroom.books.assemble` | Assemble | तैयार करें |
| `classroom.books.modulesN` | {n} modules | {n} मॉड्यूल |
| `classroom.books.lessonsN` | {n} lessons | {n} lessons |
| `classroom.books.tocSim` | tocSimilarity {s} | tocSimilarity {s} |
| `classroom.books.lessonsH` | Lessons | Lessons |
| `classroom.books.testsH` | 5 · Generate tests | 5 · टेस्ट बनाएँ |
| `classroom.books.genTests` | Generate tests | टेस्ट बनाएँ |
| `classroom.books.testsFmt` | {n} tests ({scopes}) | {n} टेस्ट ({scopes}) |
| `classroom.books.publishH` | 6 · Publish | 6 · प्रकाशित करें |
| `classroom.books.runCheck` | Run anti-derivative check | नकल-जैसी समानता की जाँच चलाएँ |
| `classroom.books.approvePublish` | Approve & publish | मंज़ूर करके प्रकाशित करें |
| `classroom.books.msgModelSaved` | Model saved | मॉडल सेव हो गया |
| `classroom.books.msgTopicCreated` | Topic created | टॉपिक बन गया |
| `classroom.books.msgBookUploaded` | Book uploaded | किताब अपलोड हो गई |
| `classroom.books.msgChapterAdded` | Chapter added | चैप्टर जुड़ गया |
| `classroom.books.msgPipelineRan` | Pipeline ran | Pipeline चल गई |
| `classroom.books.msgApproved` | Approved | मंज़ूर |
| `classroom.books.msgAssemblyBuilt` | Assembly built | कोर्स का ढाँचा बन गया |
| `classroom.books.msgTestsGenerated` | Tests generated | टेस्ट बन गए |
| `classroom.books.msgCheck` | Check | जाँच |
| `classroom.books.msgPublished` | Published as course | कोर्स के रूप में प्रकाशित हुआ |
| `classroom.books.unitsFmt` | {n} units | {n} हिस्से |

## QA checklist
- [ ] Compare key set against `en`: no missing or extra keys.
- [ ] Verify placeholder sets match for every row.
- [ ] Verify numbers use `hi-IN` formatting in the UI.
- [ ] Native-speaker review completed.
