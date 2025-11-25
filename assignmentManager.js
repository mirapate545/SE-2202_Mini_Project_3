// assignmentManager.js

//defines a class called observer
class Observer {
  constructor(prefix = "Observer →") {
    this.prefix = prefix; //sotres the prefix that we will use later when logging messages
  }

  // studentName: string, assignmentName: string, status: string
  notify(studentName, assignmentName, status) {
    // Map statuses to human-readable messages similar to example output.
    const lower = (s) => (s || "").toLowerCase();

    // if no assignment name is provided, just print generic message 
    if (!assignmentName) {
      console.log(`${this.prefix} ${studentName}: ${status}.`);
      return;
    }

    //make everything lowercase so its easier
    const st = lower(status);

    //for each status print the approopriate formatted message
    if (st === "released") {
      console.log(`${this.prefix} ${studentName}, ${assignmentName} has been released.`);
    } else if (st === "working") {
      console.log(`${this.prefix} ${studentName} is working on ${assignmentName}.`);
    } else if (st === "submitted") {
      console.log(`${this.prefix} ${studentName} has submitted ${assignmentName}.`);
    } else if (st === "final reminder" || st === "final_reminder" || st === "reminder") {
      console.log(`${this.prefix} ${studentName}, ${assignmentName} final reminder.`);
    } else if (st === "passed" || st === "pass" || st === "passsed") {
      console.log(`${this.prefix} ${studentName} has passed ${assignmentName}`);
    } else if (st === "failed" || st === "fail") {
      console.log(`${this.prefix} ${studentName} has failed ${assignmentName}`);
    } else {
      // Default notification format
      console.log(`${this.prefix} ${studentName}, ${assignmentName}: ${status}.`);
    }
  }
}

// Assignment class, this represets a single assignment for a student
class Assignment {
  constructor(assignmentName, status = "released") {
    this.assignmentName = assignmentName;
    this.status = status;
    this.#grade = null; // using private field cant be used outside this class
  }

  // Private grade storage (ES private field)
  #grade;

  // setGrade should update the grade and set status to 'passed' or 'failed'
  setGrade(value) {
    // clamp or coerce
    const g = Number(value);
    
    //this ensures the grade stays between 0 and 100 using private grade
    if (Number.isNaN(g) || g < 0) {
      this.#grade = 0;
    } else if (g > 100) {
      this.#grade = 100;
    } else {
      this.#grade = g;
    }

    // Passing threshold: > 50 is pass, otherwise fail (per spec)
    if (this.#grade > 50) {
      this.status = "passed";
    } else {
      this.status = "failed";
    }
  }

  // Return the stored numeric grade or null if not graded
  getGradeValue() {
    return this.#grade;
  }
}

//this is the student class, which represents a student
class Student {
  constructor(fullName, email, observer) {
    this.fullName = fullName || "";
    this.email = email || "";
    this.assignmentStatuses = []; // array of Assignment objects
    this.overallGrade = null;
    this.observer = observer;

    // For handling in-flight working timers for assignments:
    // map assignmentName -> { workTimerId: number|null, submitting: boolean }
    this._workState = new Map();
  }

  //the following are setters for the class
  setFullName(name) {
    this.fullName = name;
  }

  setEmail(email) {
    this.email = email;
  }

  // Find assignment object by name (case-sensitive per spec)
  _findAssignmentObj(assignmentName) {
    return this.assignmentStatuses.find(a => a.assignmentName === assignmentName) || null;
  }

  // updateAssignmentStatus(name, grade = null, forcedStatus = null)
  // - If assignment doesn't exist, it's added (status: released or forcedStatus)
  // - If grade provided, calls setGrade on assignment
  // - If forcedStatus provided, it will overwrite status (used for reminders)
  updateAssignmentStatus(name, grade = null, forcedStatus = null) {
    let a = this._findAssignmentObj(name);
    if (!a) {
      const initial = forcedStatus || "released";
      a = new Assignment(name, initial);
      this.assignmentStatuses.push(a);
      // Notify that assignment has been released (or whatever forcedStatus)
      this._notify(name, a.status);
    }

    if (grade !== null && grade !== undefined) {
      a.setGrade(grade);
      this._notify(name, a.status);
      this._updateOverallGrade();
      return;
    }

    if (forcedStatus) {
      a.status = forcedStatus;
      this._notify(name, a.status);
      // If forcedStatus is a terminal/grading state, update overall
      if (forcedStatus === "passed" || forcedStatus === "failed") {
        this._updateOverallGrade();
      }
      return;
    }

    // If called with only name and no grade/status, ensure it's at least 'released'
    if (!a.status) {
      a.status = "released";
      this._notify(name, a.status);
    }
  }

  // getAssignmentStatus should return 'Pass', 'Fail', or "Hasn't been assigned"
  // It will also interpret graded assignments.
  getAssignmentStatus(name) {
    const a = this._findAssignmentObj(name);
    if (!a) {
      return "Hasn't been assigned";
    }

    // If graded (status 'passed'/'failed')
    const st = (a.status || "").toLowerCase();
    if (st === "passed" || st === "failed") {
      return st === "passed" ? "Pass" : "Fail";
    }

    // Otherwise return the current status string
    return a.status;
  }

  // getGrade returns average of all assignments that have grades (equally weighted)
  getGrade() {
    const grades = this.assignmentStatuses
      .map(a => a.getGradeValue())
      .filter(g => g !== null && g !== undefined);

    if (grades.length === 0) return null;
    const sum = grades.reduce((s, x) => s + x, 0);
    const avg = sum / grades.length;
    this.overallGrade = avg;
    return avg;
  }

  _updateOverallGrade() {
    this.overallGrade = this.getGrade();
  }

  // Internal notify helper (centralizes observer calls)
  _notify(assignmentName, status) {
    if (this.observer && typeof this.observer.notify === "function") {
      this.observer.notify(this.fullName, assignmentName, status);
    }
  }

  // startWorking takes assignment name, sets status to "working",
  // and (async) waits 500ms before calling submitAssignment.
  // If sendReminder occurs first, the assignment should be submitted early.
  startWorking(assignmentName) {
    // Ensure assignment exists; if not, released
    this.updateAssignmentStatus(assignmentName);

    const a = this._findAssignmentObj(assignmentName);
    if (!a) return; // defensive

    // If already graded/submitted, do nothing
    const st = (a.status || "").toLowerCase();
    if (st === "submitted" || st === "passed" || st === "failed") {
      return;
    }

    // set to working and notify
    a.status = "working";
    this._notify(assignmentName, "working");

    // If there's already a pending work timer for this assignment, clear it
    const existing = this._workState.get(assignmentName);
    if (existing && existing.workTimerId) {
      clearTimeout(existing.workTimerId);
    }

    // Create a timer to auto-submit after 500ms
    const timerId = setTimeout(() => {
      // When that fires, perform submission (unless already submitted)
      this.submitAssignment(assignmentName);
      // cleanup in _workState
      const s = this._workState.get(assignmentName);
      if (s) {
        s.workTimerId = null;
      }
    }, 500);

    this._workState.set(assignmentName, { workTimerId: timerId, submitting: false });
  }

  // submitAssignment: marks as submitted, notifies, then waits 500ms and assigns a random grade
  // If already submitted/graded, it's a no-op
  submitAssignment(assignmentName) {
    let a = this._findAssignmentObj(assignmentName);
    if (!a) {
      // If not present, add it and mark submitted
      a = new Assignment(assignmentName, "submitted");
      this.assignmentStatuses.push(a);
    }

    // If assignment already graded (passed/failed) - do nothing
    const s = (a.status || "").toLowerCase();
    if (s === "passed" || s === "failed") return;

    // If already submitted, we still might be in the grading timeout; but we avoid re-submitting
    if (s === "submitted") {
      // already submitted; nothing to do
      return;
    }

    // set status to submitted and notify
    a.status = "submitted";
    this._notify(assignmentName, "submitted");

    // If there was a pending work timer, cancel it (because we've submitted early)
    const workStateEntry = this._workState.get(assignmentName);
    if (workStateEntry && workStateEntry.workTimerId) {
      clearTimeout(workStateEntry.workTimerId);
      workStateEntry.workTimerId = null;
    }

    // Now asynchronously grade after 500ms
    setTimeout(() => {
      // Assign random grade 0..100 inclusive using Math.random()
      const grade = Math.floor(Math.random() * 101);
      a.setGrade(grade);
      // Notify about pass/fail
      this._notify(assignmentName, a.status);
      // update overall
      this._updateOverallGrade();
    }, 500);
  }
}

// ClassList manager
class ClassList {
  constructor(observer) {
    this.students = [];
    this.observer = observer;
  }

  addStudent(student) {
    this.students.push(student);
    // Print student added notification directly per spec
    console.log(`${student.fullName} has been added to the classlist.`);
  }

  removeStudent(studentOrName) {
    const name = typeof studentOrName === "string" ? studentOrName : studentOrName.fullName;
    const idx = this.students.findIndex(s => s.fullName === name);
    if (idx >= 0) {
      this.students.splice(idx, 1);
      return true;
    }
    return false;
  }

  findStudentByName(fullName) {
    return this.students.find(s => s.fullName === fullName) || null;
  }

  // findOutstandingAssignments(assignmentName?)
  // If assignmentName provided:
  //   return list of student names who have not yet submitted the assignment (i.e., not submitted nor graded)
  // If no assignmentName provided:
  //   return list of student names who have any assignment that is released but not yet submitted.
  findOutstandingAssignments(assignmentName = null) {
    const results = [];

    if (assignmentName) {
      for (const s of this.students) {
        const a = s.assignmentStatuses.find(x => x.assignmentName === assignmentName);
        if (!a) {
          // not assigned => outstanding (per spec "have not yet submitted")
          results.push(s.fullName);
          continue;
        }
        const st = (a.status || "").toLowerCase();
        // If status is any of: released, working, final reminder, or submitted but not yet graded?
        // We want only those who have NOT submitted. If status is 'submitted' but not graded,
        // the spec says returned list should not include students who have already submitted the assignment.
        // So if status === 'submitted' then they have submitted, so exclude.
        if (st === "submitted" || st === "passed" || st === "failed") {
          // exclude
          continue;
        } else {
          results.push(s.fullName);
        }
      }
    } else {
      // No specific assignment name: return students who have any assignment "released" but not yet submitted.
      for (const s of this.students) {
        const hasReleased = s.assignmentStatuses.some(a => {
          const st = (a.status || "").toLowerCase();
          return st === "released";
        });
        if (hasReleased) results.push(s.fullName);
      }
    }

    return results;
  }

  // releaseAssignmentsParallel(assignmentNames)
  // Release each assignment to all students in parallel and return a Promise that resolves when releases done.
  // We'll use Promise.all to satisfy the concurrency requirement.
  releaseAssignmentsParallel(assignmentNames = []) {
    // create array of promises: for each assignmentName, create a Promise that updates all students
    const releasePromises = assignmentNames.map(name => {
      return new Promise((resolve) => {
        // We'll perform updates synchronously here, but wrap in microtask to be 'async'.
        // For each student, call their updateAssignmentStatus(name) which will notify observer.
        for (const s of this.students) {
          s.updateAssignmentStatus(name); // default will create with 'released' and notify
        }
        resolve(name);
      });
    });

    // Return a Promise that resolves after all releases
    return Promise.all(releasePromises);
  }

  // sendReminder(assignmentName)
  // Notifies all students who have not yet completed the assignment:
  // - update the assignment status to 'final reminder', triggering the Observer notification
  // - cause the assignment to be submitted even if the student is still working (or hasn't started)
  sendReminder(assignmentName) {
    for (const s of this.students) {
      const a = s.assignmentStatuses.find(x => x.assignmentName === assignmentName);
      const needsReminder = !a || !["submitted", "passed", "failed"].includes((a.status || "").toLowerCase());
      if (needsReminder) {
        // Use updateAssignmentStatus with forcedStatus 'final reminder' so that the student's observer call happens
        s.updateAssignmentStatus(assignmentName, null, "final reminder");
        // Then force submission (this will change status to submitted and later be graded)
        s.submitAssignment(assignmentName);
      }
    }
  }
}

/* === Example usage from the spec ===

Uncomment below to run a quick test. Output should look similar to example in the prompt,
but note that grades are randomized so pass/fail order may vary.

*/

// Example test (uncomment to run)

const observer = new Observer();
const classList = new ClassList(observer);

const s1 = new Student("Alice Smith", "alice@example.com", observer);
const s2 = new Student("Bob Jones", "bob@example.com", observer);

classList.addStudent(s1);
classList.addStudent(s2);

// release assignments in parallel
classList.releaseAssignmentsParallel(["A1", "A2"]).then(() => {
  s1.startWorking("A1");
  s2.startWorking("A2");

  // send a reminder for A1 after 200ms (this should cause Alice's A1 to submit early)
  setTimeout(() => classList.sendReminder("A1"), 200);
});


module.exports = {
  Observer,
  Assignment,
  Student,
  ClassList
};
