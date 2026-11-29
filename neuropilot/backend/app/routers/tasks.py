"""Task Automation with human approval workflow."""

from __future__ import annotations

from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.task import TaskRun
from ..models.user import User
from ..schemas.task import TaskApprove, TaskCreate, TaskResponse
from ..security import get_current_user
from ..ai.llm import LLMClient

router = APIRouter(prefix="/tasks", tags=["Task Automation"])


TASK_TEMPLATES = [
    {
        "template_name": "document_synthesis",
        "title": "Synthesize & Export Document Report",
        "description": "Scans uploaded documents, generates an executive brief, and prepares an exportable document.",
        "parameters": {"format": "markdown", "detail_level": "comprehensive"},
    },
    {
        "template_name": "code_refactor_audit",
        "title": "Automated Security & Performance Code Audit",
        "description": "Reviews codebase for vulnerabilities, complexity bottlenecks, and generates test recommendations.",
        "parameters": {"security_check": True, "performance_check": True},
    },
    {
        "template_name": "study_roadmap_generator",
        "title": "Generate Personalized 14-Day Study Plan",
        "description": "Builds a structured milestone schedule with recommended resources and practice goals.",
        "parameters": {"duration_days": 14, "intensity": "moderate"},
    },
]


@router.get("/templates")
def list_task_templates():
    return TASK_TEMPLATES


@router.post("/propose", response_model=TaskResponse)
def propose_task(
    req: TaskCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """AI creates an execution plan that is held in 'pending_approval' queue."""
    client = LLMClient()
    plan_prompt = [
        {"role": "system", "content": "You are an automated task planner. Formulate a 3-step action plan describing exactly what actions will be executed when approved. Return JSON list: [{\"step\": 1, \"action\": \"Action description\"}]"},
        {"role": "user", "content": f"Task: {req.title}\nTemplate: {req.template_name}\nParameters: {req.parameters}"}
    ]
    raw = client.complete(plan_prompt, temperature=0.2, max_tokens=300)
    try:
        import json, re
        cleaned = re.sub(r"^```[a-zA-Z]*\n?", "", raw.strip()).rstrip("```").strip()
        plan = json.loads(cleaned)
    except Exception:
        plan = [
            {"step": 1, "action": f"Initialize task context for {req.title}"},
            {"step": 2, "action": "Process input parameters and execute core operations"},
            {"step": 3, "action": "Generate deliverables and final summary report"},
        ]

    task_run = TaskRun(
        user_id=current_user.id,
        title=req.title,
        template_name=req.template_name,
        status="pending_approval",
        plan=plan,
        parameters=req.parameters,
        result={},
    )
    db.add(task_run)
    db.commit()
    db.refresh(task_run)
    return task_run


@router.get("/queue", response_model=List[TaskResponse])
def list_tasks(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(TaskRun)
        .filter(TaskRun.user_id == current_user.id)
        .order_by(TaskRun.created_at.desc())
        .all()
    )


@router.post("/{task_id}/decision", response_model=TaskResponse)
def decide_task(
    task_id: str,
    decision: TaskApprove,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """User human-in-the-loop approves or rejects a proposed plan."""
    task = db.query(TaskRun).filter(TaskRun.id == task_id, TaskRun.user_id == current_user.id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    if decision.action == "reject":
        task.status = "rejected"
        db.commit()
        db.refresh(task)
        return task

    # If approved, execute the task
    task.status = "running"
    db.commit()

    # Execution simulation with real summary output
    client = LLMClient()
    exec_prompt = [
        {"role": "system", "content": "You are the Task Execution Engine. All approval criteria met. Produce the definitive output report of the completed task."},
        {"role": "user", "content": f"Task: {task.title}\nPlan: {task.plan}"}
    ]
    output = client.complete(exec_prompt, temperature=0.3, max_tokens=800)

    task.status = "completed"
    task.result = {
        "output_summary": output,
        "completed_steps": len(task.plan or []),
        "success": True,
    }
    db.commit()
    db.refresh(task)
    return task
