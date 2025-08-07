const firebaseConfig = {
    apiKey: "AIzaSyB7XFyQgYQtSR8MIiQ4gWRbwNUbnSYKe5s",
    authDomain: "hcitest-a31fe.firebaseapp.com",
    projectId: "hcitest-a31fe",
    storageBucket: "hcitest-a31fe.firebasestorage.app",
    messagingSenderId: "1077426886441",
    appId: "1:1077426886441:web:1e45dfc838b48e34f20938"
  };
  
  firebase.initializeApp(firebaseConfig);
  const auth = firebase.auth();
  const db = firebase.firestore();
  
  // Global duration variable for session expiration
  let duration = 10; // Default 10 minutes
  
  // Page-specific logic based on pathname
  const page = window.location.pathname.split("/").pop();
  
  if (page === "index.html" || page === "") {
    // Login Page Logic
    window.login = async () => {
      const email = document.getElementById("email").value;
      const password = document.getElementById("password").value;
      try {
        await auth.signInWithEmailAndPassword(email, password);
        window.location.href = "dashboard.html";
      } catch (error) {
        alert("Login failed: " + error.message);
      }
    };
  }
  
  if (page === "dashboard.html") {
    // Dashboard Page Logic
    auth.onAuthStateChanged(async (user) => {
      if (!user) {
        window.location.href = "index.html";
        return;
      }
      document.getElementById("lecturer-name").textContent = user.displayName || user.email;
      const modulesRef = db.collection("lecturers").doc(user.uid).collection("modules");
      const sessionsRef = db.collection("lecturers").doc(user.uid).collection("sessions");
      const moduleCards = document.getElementById("module-cards");
  
      // Fetch modules
      const moduleSnapshot = await modulesRef.get();
      moduleCards.innerHTML = "";
      moduleSnapshot.forEach(async (doc) => {
        const module = { id: doc.id, ...doc.data() };
        const sessionSnapshot = await sessionsRef.where("moduleId", "==", module.id).where("expiresAt", ">", new Date()).get();
        const isActive = !sessionSnapshot.empty;
        const card = `
          <div class="col-md-4 module-card">
            <div class="card">
              ${isActive ? '<span class="active-session">Active</span>' : ""}
              <div class="card-body">
                <h5 class="card-title">${module.name}</h5>
                <button class="btn btn-primary" onclick="goToCreateClass('${module.id}', '${module.name}')">Create Class</button>
                <button class="btn btn-secondary" onclick="viewPastClasses('${module.id}')">View Past Classes</button>
              </div>
            </div>
          </div>`;
        moduleCards.innerHTML += card;
  
        // If active session, attach click event to card for overlay
        if (isActive) {
          const cardElement = moduleCards.lastElementChild;
          cardElement.addEventListener("click", () => showSessionOverlay(module.id, module.name, sessionSnapshot.docs[0].data()));
        }
      });
    });
  
    window.goToCreateClass = (moduleId, moduleName) => {
      window.location.href = `create-class.html?moduleId=${moduleId}&moduleName=${encodeURIComponent(moduleName)}`;
    };
  
    window.viewPastClasses = (moduleId) => {
      console.log(`View past classes for module: ${moduleId}`);
      // Implement past classes page if needed
    };
  
    window.showSessionOverlay = (moduleId, moduleName, session) => {
      document.getElementById("overlay-module").textContent = moduleName;
      document.getElementById("overlay-pin").textContent = session.pin;
      const qrDiv = document.getElementById("overlay-qr");
      qrDiv.innerHTML = "";
      QRCode.toCanvas(qrDiv, `${window.location.origin}/join-class.html?sessionId=${session.sessionId}`, { width: 200 }, (err) => {
        if (err) console.error(err);
      });
      document.getElementById("session-overlay").style.display = "block";
    };
  
    window.closeOverlay = () => {
      document.getElementById("session-overlay").style.display = "none";
    };
  
    window.signOut = () => {
      auth.signOut().then(() => (window.location.href = "index.html"));
    };
  }
  
  if (page === "create-class.html") {
    // Create Class Page Logic
    auth.onAuthStateChanged(async (user) => {
      if (!user) {
        window.location.href = "index.html";
        return;
      }
  
      const urlParams = new URLSearchParams(window.location.search);
      const moduleId = urlParams.get("moduleId");
      const moduleName = decodeURIComponent(urlParams.get("moduleName"));
      document.getElementById("module-name").textContent = moduleName;
  
      const sessionsRef = db.collection("lecturers").doc(user.uid).collection("sessions");
      const activeSession = await sessionsRef.where("moduleId", "==", moduleId).where("expiresAt", ">", new Date()).get();
      if (!activeSession.empty) {
        alert("An active session already exists for this module.");
        window.location.href = "dashboard.html";
        return;
      }
  
      let sessionId = null;
      const submissionsBody = document.getElementById("submissions-body");
  
      document.getElementById("generate-qr").addEventListener("click", async () => {
        const pin = Math.floor(100000 + Math.random() * 900000).toString(); // 6-digit PIN
        sessionId = db.collection("lecturers").doc(user.uid).collection("sessions").doc().id;
        const expiresAt = new Date(Date.now() + duration * 60 * 1000);
        const sessionData = {
          sessionId,
          moduleId,
          pin,
          createdAt: new Date(),
          expiresAt,
          duration
        };
  
        // Save session to Firebase
        await sessionsRef.doc(sessionId).set(sessionData);
        document.getElementById("pin").textContent = pin;
        const qrDiv = document.getElementById("qr-code");
        qrDiv.innerHTML = "";
        QRCode.toCanvas(qrDiv, `${window.location.origin}/join-class.html?sessionId=${sessionId}`, { width: 200 }, (err) => {
          if (err) console.error(err);
        });
  
        // Set up real-time listener for submissions
        const registersRef = sessionsRef.doc(sessionId).collection("registers");
        registersRef.orderBy("timestamp", "desc").onSnapshot((snapshot) => {
          submissionsBody.innerHTML = "";
          snapshot.forEach((doc) => {
            const data = doc.data();
            const row = `
              <tr>
                <td>${data.studentId}</td>
                <td>${data.timestamp.toDate().toLocaleString()}</td>
              </tr>`;
            submissionsBody.innerHTML += row;
          });
        });
      });
  
      window.setDuration = (minutes) => {
        duration = minutes;
        alert(`Session duration set to ${minutes} minutes`);
      };
    });
  }
  
  if (page === "join-class.html") {
    // Student Join Class Page Logic
    window.submitAttendance = async () => {
      const feedbackDiv = document.getElementById("feedback");
      const sessionId = new URLSearchParams(window.location.search).get("sessionId");
      const pin = document.getElementById("pin-input").value.trim();
      const studentId = document.getElementById("student-id").value.trim();
  
      if (!pin || !studentId) {
        feedbackDiv.innerHTML = '<div class="alert alert-danger">Please enter both PIN and Student ID.</div>';
        return;
      }
  
      try {
        const sessionRef = db.collectionGroup("sessions").where("sessionId", "==", sessionId).where("pin", "==", pin);
        const sessionSnapshot = await sessionRef.get();
        if (sessionSnapshot.empty) {
          feedbackDiv.innerHTML = '<div class="alert alert-danger">Invalid session or PIN.</div>';
          return;
        }
  
        const session = sessionSnapshot.docs[0];
        if (session.data().expiresAt.toDate() < new Date()) {
          feedbackDiv.innerHTML = '<div class="alert alert-danger">This session has expired.</div>';
          return;
        }
  
        // Check if student has already submitted for this session
        const existingSubmission = await session.ref.collection("registers").where("studentId", "==", studentId).get();
        if (!existingSubmission.empty) {
          feedbackDiv.innerHTML = '<div class="alert alert-warning">You have already submitted attendance for this session.</div>';
          return;
        }
  
        // Record attendance
        await session.ref.collection("registers").add({
          studentId,
          timestamp: new Date()
        });
  
        feedbackDiv.innerHTML = '<div class="alert alert-success">Attendance recorded successfully!</div>';
        document.getElementById("pin-input").value = "";
        document.getElementById("student-id").value = "";
      } catch (error) {
        feedbackDiv.innerHTML = `<div class="alert alert-danger">Error: ${error.message}</div>`;
      }
    };
  }