from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.auth import require_league_enabled, verify_internal_service_or_admin
from app.database import get_db
from app.services.verified_company_share import get_verified_company_data

router = APIRouter(
    prefix="/internal/league",
    tags=["League Verified Company Bridge"],
    dependencies=[Depends(require_league_enabled), Depends(verify_internal_service_or_admin)],
)


@router.get("/verified-companies/{company_id}")
def read_verified_company_for_vault(company_id: str, db: Session = Depends(get_db)):
    data = get_verified_company_data(db, company_id)
    if not data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No verified Startup League profile found for company",
        )
    return data
