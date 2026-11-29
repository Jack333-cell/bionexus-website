"""NCBI access via Biopython Entrez: PubMed search/abstracts and GenBank sequence fetch.

NCBI policy: identify yourself with an email; ≤3 requests/s without an API key, ≤10/s with one.
"""
from __future__ import annotations

import os
from dataclasses import dataclass

from Bio import Entrez, SeqIO
import Bio.Entrez.Parser  # noqa: F401  (needed for the cache-directory override)


def configure(email: str | None = None, api_key: str | None = None) -> None:
    # Serverless hosts have a read-only home directory; cache NCBI DTD/XSD files in /tmp instead.
    try:
        home = os.path.expanduser("~")
        if not os.access(home, os.W_OK):
            Entrez.Parser.DataHandler.directory = "/tmp/biopython"
    except Exception:
        pass
    Entrez.email = email or os.getenv("NCBI_EMAIL") or "bionexus-app@example.org"
    key = api_key or os.getenv("NCBI_API_KEY")
    if key:
        Entrez.api_key = key
    Entrez.tool = "BioNexus"


@dataclass
class Paper:
    pmid: str
    title: str
    journal: str
    year: str
    authors: str
    abstract: str
    doi: str

    @property
    def url(self) -> str:
        return f"https://pubmed.ncbi.nlm.nih.gov/{self.pmid}/"


def search_pubmed(query: str, max_results: int = 10, sort: str = "relevance") -> list[str]:
    with Entrez.esearch(db="pubmed", term=query, retmax=max_results, sort=sort) as h:
        rec = Entrez.read(h)
    return list(rec.get("IdList", []))


def fetch_papers(pmids: list[str]) -> list[Paper]:
    if not pmids:
        return []
    with Entrez.efetch(db="pubmed", id=",".join(pmids), retmode="xml") as h:
        data = Entrez.read(h)
    papers = []
    for art in data.get("PubmedArticle", []):
        mc = art["MedlineCitation"]
        a = mc["Article"]
        abstract_parts = a.get("Abstract", {}).get("AbstractText", [])
        abstract = "\n".join(
            (f"{p.attributes.get('Label')}: " if getattr(p, "attributes", {}).get("Label") else "") + str(p)
            for p in abstract_parts
        )
        authors = []
        for au in a.get("AuthorList", [])[:6]:
            if "LastName" in au:
                authors.append(f"{au['LastName']} {au.get('Initials', '')}".strip())
        if len(a.get("AuthorList", [])) > 6:
            authors.append("et al.")
        date = a.get("Journal", {}).get("JournalIssue", {}).get("PubDate", {})
        year = str(date.get("Year") or date.get("MedlineDate", "")[:4])
        doi = ""
        for aid in art.get("PubmedData", {}).get("ArticleIdList", []):
            if getattr(aid, "attributes", {}).get("IdType") == "doi":
                doi = str(aid)
        papers.append(Paper(
            pmid=str(mc["PMID"]),
            title=str(a.get("ArticleTitle", "")),
            journal=str(a.get("Journal", {}).get("Title", "")),
            year=year,
            authors=", ".join(authors),
            abstract=abstract or "(No abstract available on PubMed.)",
            doi=doi,
        ))
    return papers


def fetch_sequence(accession: str, db: str = "nucleotide") -> tuple[str, str, str]:
    """Return (id, description, sequence) for a GenBank/RefSeq accession."""
    with Entrez.efetch(db=db, id=accession.strip(), rettype="fasta", retmode="text") as h:
        rec = SeqIO.read(h, "fasta")
    return rec.id, rec.description, str(rec.seq)
