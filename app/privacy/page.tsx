import type { Metadata } from "next";
import Link from "next/link";
import LegalPage, { ContactLine } from "../components/LegalPage";
import { site } from "../lib/site";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How BioNexus collects, uses and protects personal data.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="Privacy"
      title="Privacy Policy"
      intro="Plain-language explanation of what data BioNexus handles, why, who processes it, and the rights you have."
    >
      <h2>1. Who we are</h2>
      <p>
        BioNexus is an early-stage AI platform for biotechnology and bioinformatics, founded and operated by{" "}
        {site.founder} (“BioNexus”, “we”, “us”). This policy covers this website ({site.url.replace("https://", "")}), the BioNexus tools at{" "}
        {site.url.replace("https://", "")}/tools (including the Android app, which opens them), and the earlier beta app at{" "}
        {site.streamlitUrl.replace("https://", "")}. BioNexus is the data controller
        (Kenya) / data fiduciary (India) for the personal data described here.
      </p>

      <h2>2. What we collect and why</h2>
      <table className="legal-table">
        <thead>
          <tr><th>Data</th><th>Where</th><th>Purpose</th><th>Kept for</th></tr>
        </thead>
        <tbody>
          <tr>
            <td>Name, email, role, institution (optional)</td>
            <td>Early-access form</td>
            <td>Sending updates about BioNexus; understanding who uses it</td>
            <td>Until you ask us to remove you, or BioNexus stops operating</td>
          </tr>
          <tr>
            <td>Feedback message, rating, feature, optional email</td>
            <td>Feedback form</td>
            <td>Improving BioNexus and replying to you if you gave an email</td>
            <td>Up to 24 months, then deleted or anonymised</td>
          </tr>
          <tr>
            <td>Sequences, protein data, search queries, uploaded PDFs, chat questions</td>
            <td>Analysis app</td>
            <td>Running the analysis or explanation you asked for</td>
            <td>Not stored by BioNexus — held only in your browser session and discarded when it ends</td>
          </tr>
          <tr>
            <td>A one-way hash of your IP address and request times</td>
            <td>Analysis app</td>
            <td>Fair-use limits that protect the free service from abuse</td>
            <td>In server memory only, rolling one-hour window; cleared on restart</td>
          </tr>
          <tr>
            <td>Cookies set by Google recording a visit and whether an analysis was then run</td>
            <td>Google Ads tag (only while an advertising campaign is running)</td>
            <td>Counting how many people who clicked an advert went on to use a tool</td>
            <td>Per Google&rsquo;s own retention; no sequences or results are sent</td>
          </tr>
          <tr>
            <td>Standard technical logs (IP address, browser, pages, errors)</td>
            <td>Hosting providers</td>
            <td>Security and keeping the services running</td>
            <td>Per the hosting providers’ own retention periods</td>
          </tr>
        </tbody>
      </table>
      <p>
        We rely on your <b>consent</b> (given when you submit a form or use the app), which you may withdraw at any
        time. We never sell personal data, and we never use your scientific inputs to train AI models or for advertising.
        If BioNexus is running a search advertising campaign, we measure how many visits led to an analysis being run
        — see the Google Ads entries below. That measurement records that an analysis happened, never what it held.
      </p>

      <h2>3. Third parties that process data for us</h2>
      <ul>
        <li><b>Vercel</b> — hosts this website and the BioNexus tools, including the analysis server. <b>Streamlit Community Cloud (Snowflake)</b> — hosts the earlier beta app.</li>
        <li><b>Supabase</b> — stores early-access sign-ups and feedback.</li>
        <li>
          <b>AI providers</b> — when you ask for an AI explanation, summary or chat answer, the relevant text (computed
          results, abstract or PDF text, or your question) is sent to <b>Groq</b> and/or <b>Google (Gemini API)</b>.
          Groq’s terms state it does not train models on API inputs or outputs. Google’s free Gemini API tier may use
          submitted content to improve Google’s products. Your name and email are never sent to AI providers.
        </li>
        <li>
          <b>Google Ads</b> — while an advertising campaign is running, Google&rsquo;s tag loads on this site and sets
          cookies so Google can report how many advert clicks led to an analysis. It receives the fact that an analysis
          ran and which tool it was, never your sequences, files or results. When no campaign is running the tag is not
          loaded at all. You can opt out at{" "}
          <a href="https://adssettings.google.com">adssettings.google.com</a>.
        </li>
        <li>
          <b>NCBI (US National Library of Medicine)</b> — receives your PubMed search terms and GenBank accession
          numbers to return results, together with a BioNexus contact address as NCBI requires.
        </li>
      </ul>
      <p>
        These providers are based mainly in the United States, so data may be transferred outside Kenya and India.
        We use established providers that publish security and data-protection commitments.
      </p>

      <h2>4. Please don’t upload sensitive data</h2>
      <p>
        During the beta, do not upload patient-identifiable or clinical data, human genetic data that could identify a
        person, confidential or unpublished proprietary data, or anything you are not permitted to share with the AI
        providers above. Computed analyses (DNA, protein) never leave the BioNexus server; AI features do.
      </p>

      <h2>5. Your rights</h2>
      <p>
        Under Kenya’s <b>Data Protection Act, 2019</b> you have the right to be informed about how your data is used,
        to access it, to object to processing, and to have inaccurate or unneeded data corrected or deleted. Under
        India’s <b>Digital Personal Data Protection Act, 2023</b> you have the right to information about processing,
        to correction and erasure, to withdraw consent, to nominate someone to act for you, and to grievance redressal.
      </p>
      <p>
        To exercise any right, <ContactLine />. We will respond as quickly as we can, and always within the time
        limits the law requires. If you are not satisfied, you may complain to Kenya’s{" "}
        <a href="https://www.odpc.go.ke/" target="_blank" rel="noopener">Office of the Data Protection Commissioner</a>{" "}
        or, after using our grievance process, to the Data Protection Board of India.
      </p>

      <h2>6. Children</h2>
      <p>BioNexus is intended for adults (18+), such as university students, researchers and professionals.</p>

      <h2>7. Security</h2>
      <p>
        Data is transmitted over HTTPS. Sign-up and feedback records are protected by database access rules that let
        the public website add records but not read them. No method of transmission or storage is perfectly secure;
        we will notify affected users and regulators of any personal-data breach as the law requires.
      </p>

      <h2>8. Changes</h2>
      <p>
        We will update this page as BioNexus grows (for example when accounts or paid plans launch) and change the
        effective date above. Significant changes will be announced to people on the early-access list.
      </p>

      <p style={{ marginTop: 32 }}>
        See also our <Link href="/terms">Terms of Use</Link>.
      </p>
    </LegalPage>
  );
}
