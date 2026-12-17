'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Plus,
  Trash2,
  FileText,
  Upload,
  CheckCircle2,
  AlertCircle,
  Users,
  Sparkles,
  Pencil,
  X,
} from 'lucide-react';
import CodeSandboxEditor, { CODING_TEMPLATES, CodingLanguage } from '@/components/CodeSandboxEditor';
import api from '@/lib/api';

interface QuestionOption {
  id: string;
  text: string;
}

interface QuestionItem {
  _id: string;
  id?: string;
  type: string;
  text: string;
  options: QuestionOption[];
  correctAnswer: any;
  marks: number;
  negativeMarks: number;
  category: string;
  explanation?: string;
}

const DEFAULT_OPTIONS: QuestionOption[] = [
  { id: 'A', text: '' },
  { id: 'B', text: '' },
  { id: 'C', text: '' },
  { id: 'D', text: '' },
];

export default function ExamQuestionsPage() {
  const params = useParams();
  const examId = String(params?.id || '');

  const [exam, setExam] = useState<any>(null);
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Single question form state
  const [type, setType] = useState('SINGLE_CHOICE');
  const [text, setText] = useState('');
  const [category, setCategory] = useState('General');
  const [marks, setMarks] = useState(1);
  const [negativeMarks, setNegativeMarks] = useState(0);
  const [options, setOptions] = useState<QuestionOption[]>(DEFAULT_OPTIONS);
  const [correctAnswer, setCorrectAnswer] = useState('A');
  const [explanation, setExplanation] = useState('');
  const [codingLanguage, setCodingLanguage] = useState<'javascript' | 'typescript' | 'python' | 'java' | 'c' | 'cpp'>('javascript');
  const [codingFunctionName, setCodingFunctionName] = useState('');
  const [codingRequiredLogic, setCodingRequiredLogic] = useState('');
  const [codingStarterCode, setCodingStarterCode] = useState('// Read input from stdin and print output\n');
  const [codingTestCases, setCodingTestCases] = useState<Array<{ input: string; expectedOutput: string }>>([
    { input: '', expectedOutput: '' },
  ]);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Bulk import state
  const [bulkText, setBulkText] = useState('');
  const [bulkFile, setBulkFile] = useState<File | null>(null);
  const [parsedPreview, setParsedPreview] = useState<any[]>([]);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);

  const loadData = useCallback(async () => {
    if (!examId) return;
    setLoading(true);
    setError(null);
    try {
      const [examRes, qRes] = await Promise.all([
        api.get(`/admin/exams/${examId}`),
        api.get(`/admin/exams/${examId}/questions`),
      ]);
      setExam(examRes.data.exam);
      setQuestions(qRes.data.questions || []);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to load exam questions.');
    } finally {
      setLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleOptionChange = (idx: number, val: string) => {
    setOptions((prev) => prev.map((opt, i) => (i === idx ? { ...opt, text: val } : opt)));
  };

  const resetQuestionForm = () => {
    setEditingQuestionId(null);
    setText('');
    setCategory('General');
    setMarks(1);
    setNegativeMarks(0);
    setOptions(DEFAULT_OPTIONS.map((o) => ({ ...o, text: '' })));
    setCorrectAnswer(type === 'TRUE_FALSE' ? 'TRUE' : 'A');
    setExplanation('');
    setCodingFunctionName('');
    setCodingRequiredLogic('');
    setCodingTestCases([{ input: '', expectedOutput: '' }]);
  };

  const handleStartEdit = (q: any) => {
    const qId = String(q._id || q.id || '');
    if (!qId) return;
    setError(null);
    setSuccessMsg(null);
    setEditingQuestionId(qId);
    const qType = String(q.type || 'SINGLE_CHOICE');
    setType(qType);
    setText(String(q.text || ''));
    setCategory(String(q.category || 'General'));
    setMarks(Number(q.marks) || 1);
    setNegativeMarks(Number(q.negativeMarks) || 0);

    const existingOpts: QuestionOption[] = Array.isArray(q.options) ? q.options : [];
    const paddedOpts = DEFAULT_OPTIONS.map((def, idx) => {
      const found = existingOpts.find((o) => String(o.id) === def.id) || existingOpts[idx];
      return { id: def.id, text: found?.text ? String(found.text) : '' };
    });
    setOptions(paddedOpts);

    if (qType === 'CODING') {
      const cfg = typeof q.correctAnswer === 'object' && q.correctAnswer !== null ? q.correctAnswer : {};
      const lang = (['javascript', 'typescript', 'python', 'java', 'c', 'cpp'].includes(
        String(cfg.language || q.topic || '').toLowerCase()
      )
        ? String(cfg.language || q.topic).toLowerCase()
        : 'javascript') as CodingLanguage;
      setCodingLanguage(lang);
      setCodingFunctionName(String(cfg.functionName || ''));
      setCodingRequiredLogic(String(cfg.requiredLogic || ''));
      setCodingStarterCode(String(cfg.starterCode || q.explanation || CODING_TEMPLATES[lang] || ''));
      const tcs = Array.isArray(cfg.testCases) && cfg.testCases.length > 0
        ? cfg.testCases.map((tc: any) => ({
            input: String(tc?.input || ''),
            expectedOutput: String(tc?.expectedOutput || ''),
          }))
        : [{ input: '', expectedOutput: '' }];
      setCodingTestCases(tcs);
      setCorrectAnswer('');
    } else if (qType === 'MULTIPLE_CHOICE') {
      setCorrectAnswer(
        Array.isArray(q.correctAnswer)
          ? q.correctAnswer.map((v: any) => String(v).trim().toUpperCase()).join(',')
          : String(q.correctAnswer || '')
      );
      setExplanation(String(q.explanation || ''));
    } else {
      setCorrectAnswer(String(q.correctAnswer ?? ''));
      setExplanation(String(q.explanation || ''));
    }

    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (!text.trim()) {
      setError('Question text is required.');
      return;
    }

    const isChoice = type === 'SINGLE_CHOICE' || type === 'MULTIPLE_CHOICE';
    const cleanOptions = isChoice
      ? options.filter((o) => o.text.trim() !== '')
      : type === 'TRUE_FALSE'
      ? [
          { id: 'TRUE', text: 'True' },
          { id: 'FALSE', text: 'False' },
        ]
      : [];

    if (isChoice && cleanOptions.length < 2) {
      setError('Please provide at least 2 options for choice questions.');
      return;
    }
    if (type === 'MULTIPLE_CHOICE') {
      const selectedCorr = correctAnswer
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      if (selectedCorr.length === 0) {
        setError('Please select at least one correct option for MAQ.');
        return;
      }
    } else if (type === 'CODING') {
      const validCases = codingTestCases.filter((tc) => tc.expectedOutput.trim() !== '');
      if (validCases.length === 0) {
        setError('Please add at least one test case with an expected output.');
        return;
      }
    } else if (type !== 'LONG_TEXT' && !correctAnswer.trim()) {
      setError('Please enter the correct answer.');
      return;
    }

    const validCodingCases =
      type === 'CODING'
        ? codingTestCases
            .filter((tc) => tc.expectedOutput.trim() !== '')
            .map((tc) => ({ input: tc.input, expectedOutput: tc.expectedOutput.trim() }))
        : [];

    setSubmitting(true);
    try {
      const payload = {
        type,
        text: text.trim(),
        category: category.trim() || 'General',
        marks: Number(marks) || 1,
        negativeMarks: Number(negativeMarks) || 0,
        options: cleanOptions,
        topic: type === 'CODING' ? codingLanguage : undefined,
        correctAnswer:
          type === 'MULTIPLE_CHOICE'
            ? correctAnswer.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean)
            : type === 'CODING'
              ? {
                  language: codingLanguage,
                  starterCode: codingStarterCode,
                  functionName: codingFunctionName.trim() || undefined,
                  requiredLogic: codingRequiredLogic.trim() || undefined,
                  testCases: validCodingCases,
                }
              : correctAnswer.trim(),
        explanation: type === 'CODING' ? codingStarterCode : explanation.trim() || undefined,
      };
      if (editingQuestionId) {
        const res = await api.patch(`/admin/questions/${editingQuestionId}`, payload);
        const updatedQ = res.data.question;
        setQuestions((prev) =>
          prev.map((item) => ((item._id || item.id) === editingQuestionId ? updatedQ : item))
        );
        resetQuestionForm();
        setSuccessMsg('Question updated successfully.');
      } else {
        const res = await api.post(`/admin/exams/${examId}/questions`, payload);
        setQuestions((prev) => [...prev, res.data.question]);
        resetQuestionForm();
        setSuccessMsg('Question added successfully.');
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || (editingQuestionId ? 'Failed to update question.' : 'Failed to add question.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    setError(null);
    try {
      await api.delete(`/admin/questions/${questionId}`);
      setQuestions((prev) => prev.filter((q) => (q._id || q.id) !== questionId));
      setSuccessMsg('Question deleted.');
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to delete question.');
    }
  };

  const handleParseBulk = async () => {
    setError(null);
    setSuccessMsg(null);
    if (!bulkFile && !bulkText.trim()) {
      setError('Please upload a document (.pdf, .docx, .txt) or paste question text.');
      return;
    }
    setParsing(true);
    try {
      let res;
      if (bulkFile) {
        const formData = new FormData();
        formData.append('file', bulkFile);
        formData.append('category', category || 'General');
        res = await api.post(`/admin/exams/${examId}/questions/parse-document`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      } else {
        res = await api.post(`/admin/exams/${examId}/questions/parse-document`, {
          text: bulkText,
          category: category || 'General',
        });
      }
      setParsedPreview(res.data.questions || []);
      setSuccessMsg(`Parsed ${res.data.count || 0} question(s). Review and click "Import All" below.`);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to parse document.');
    } finally {
      setParsing(false);
    }
  };

  const handleBulkImport = async () => {
    if (parsedPreview.length === 0) return;
    setImporting(true);
    setError(null);
    try {
      const res = await api.post(`/admin/exams/${examId}/questions/bulk`, {
        questions: parsedPreview,
      });
      setQuestions((prev) => [...prev, ...(res.data.questions || [])]);
      setParsedPreview([]);
      setBulkText('');
      setBulkFile(null);
      setSuccessMsg(`Imported ${res.data.count || parsedPreview.length} question(s) into exam.`);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to import parsed questions.');
    } finally {
      setImporting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center py-24">
        <div className="w-8 h-8 border-3 border-neutral-200 border-t-neutral-950 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex-1 bg-neutral-50/50 min-h-screen">
      <header className="bg-white border-b border-neutral-200 px-6 sm:px-8 py-5 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/admin/exams"
              className="p-2 rounded-xl border border-neutral-200 text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950 transition-colors"
              title="Back to Exam Management"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-extrabold text-neutral-950 truncate">
                  {exam?.title || 'Exam'} — Questions
                </h1>
                {exam?.status && (
                  <span className="px-2.5 py-0.5 text-[11px] font-bold rounded-full bg-neutral-100 border border-neutral-200 text-neutral-800">
                    {exam.status}
                  </span>
                )}
              </div>
              <p className="text-xs text-neutral-500 mt-0.5">
                {questions.length} question{questions.length === 1 ? '' : 's'} configured
              </p>
            </div>
          </div>

          <Link
            href={`/admin/exams/${examId}/assign`}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0072B1] hover:bg-[#005A8D] text-white text-sm font-bold transition-colors shadow-xs"
          >
            <Users className="w-4 h-4" />
            Assign Candidates
          </Link>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 sm:px-8 py-8 space-y-8">
        {error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {successMsg && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left: Add Question & Bulk Import */}
          <div className="lg:col-span-5 space-y-6">
            <form
              onSubmit={handleAddQuestion}
              className="bg-white rounded-2xl border border-neutral-200 p-6 shadow-xs space-y-4"
            >
              <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
                <h2 className="text-base font-bold text-neutral-950 flex items-center gap-2">
                  {editingQuestionId ? (
                    <>
                      <Pencil className="w-4 h-4 text-[#0072B1]" />
                      Edit Question
                    </>
                  ) : (
                    <>
                      <Plus className="w-4 h-4 text-[#0072B1]" />
                      Add Question
                    </>
                  )}
                </h2>
                {editingQuestionId && (
                  <button
                    type="button"
                    onClick={resetQuestionForm}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-500 hover:text-neutral-900 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    Cancel
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">Type</label>
                  <select
                    value={type}
                    onChange={(e) => {
                      const next = e.target.value;
                      setType(next);
                      setCorrectAnswer(next === 'TRUE_FALSE' ? 'TRUE' : next === 'SINGLE_CHOICE' ? 'A' : '');
                    }}
                    className="w-full px-3 py-2 text-sm border border-neutral-200 rounded-xl bg-white text-neutral-900 focus:outline-none focus:border-neutral-950"
                  >
                    <option value="SINGLE_CHOICE">MCQ (Single Choice)</option>
                    <option value="MULTIPLE_CHOICE">MAQ (Multiple Answers)</option>
                    <option value="TRUE_FALSE">True / False</option>
                    <option value="SHORT_TEXT">Text Input (Short Answer)</option>
                    <option value="LONG_TEXT">Text Input (Paragraph)</option>
                    <option value="NUMERIC">Numeric Input</option>
                    <option value="CODING">Coding (JS / Python)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">Category</label>
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-neutral-200 rounded-xl bg-white text-neutral-900 focus:outline-none focus:border-neutral-950"
                    placeholder="General"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Question Text</label>
                <textarea
                  rows={3}
                  required
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-neutral-200 rounded-xl bg-white text-neutral-900 focus:outline-none focus:border-neutral-950"
                  placeholder="Enter the question prompt..."
                />
              </div>

              {(type === 'SINGLE_CHOICE' || type === 'MULTIPLE_CHOICE') && (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-neutral-700">Options</label>
                  {options.map((opt, idx) => (
                    <div key={opt.id} className="flex items-center gap-2">
                      <span className="w-7 h-8 flex items-center justify-center rounded-lg bg-neutral-100 border border-neutral-200 text-xs font-bold text-neutral-800 shrink-0">
                        {opt.id}
                      </span>
                      <input
                        type="text"
                        value={opt.text}
                        onChange={(e) => handleOptionChange(idx, e.target.value)}
                        placeholder={`Option ${opt.id}`}
                        className="flex-1 px-3 py-1.5 text-sm border border-neutral-200 rounded-xl bg-white text-neutral-900 focus:outline-none focus:border-neutral-950"
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-1">
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">Marks</label>
                  <input
                    type="number"
                    min={0.5}
                    step={0.5}
                    value={marks}
                    onChange={(e) => setMarks(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-neutral-200 rounded-xl bg-white text-neutral-900 focus:outline-none focus:border-neutral-950"
                  />
                </div>
                <div className="col-span-1">
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">Negative</label>
                  <input
                    type="number"
                    min={0}
                    step={0.25}
                    value={negativeMarks}
                    onChange={(e) => setNegativeMarks(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-neutral-200 rounded-xl bg-white text-neutral-900 focus:outline-none focus:border-neutral-950"
                  />
                </div>
                <div className={type === 'SINGLE_CHOICE' || type === 'TRUE_FALSE' ? 'col-span-1' : 'col-span-3'}>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    {type === 'MULTIPLE_CHOICE'
                      ? 'Correct Options (Select all that apply)'
                      : type === 'LONG_TEXT'
                        ? 'Expected Keywords / Reference Answer (optional, comma-separated)'
                        : 'Correct Answer'}
                  </label>
                  {type === 'SINGLE_CHOICE' ? (
                    <select
                      value={correctAnswer}
                      onChange={(e) => setCorrectAnswer(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-neutral-200 rounded-xl bg-white text-neutral-900 focus:outline-none focus:border-neutral-950"
                    >
                      {options.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.id}
                        </option>
                      ))}
                    </select>
                  ) : type === 'MULTIPLE_CHOICE' ? (
                    <div className="flex flex-wrap gap-2">
                      {options.map((o) => {
                        const selectedList = correctAnswer
                          .split(',')
                          .map((s) => s.trim().toUpperCase())
                          .filter(Boolean);
                        const isChecked = selectedList.includes(o.id);
                        return (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => {
                              const next = isChecked
                                ? selectedList.filter((id) => id !== o.id)
                                : [...selectedList, o.id].sort();
                              setCorrectAnswer(next.join(','));
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                              isChecked
                                ? 'bg-[#0072B1] border-[#0072B1] text-white'
                                : 'bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-50'
                            }`}
                          >
                            {o.id}
                          </button>
                        );
                      })}
                    </div>
                  ) : type === 'TRUE_FALSE' ? (
                    <select
                      value={correctAnswer}
                      onChange={(e) => setCorrectAnswer(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-neutral-200 rounded-xl bg-white text-neutral-900 focus:outline-none focus:border-neutral-950"
                    >
                      <option value="TRUE">TRUE</option>
                      <option value="FALSE">FALSE</option>
                    </select>
                  ) : type === 'LONG_TEXT' ? (
                    <textarea
                      rows={2}
                      value={correctAnswer}
                      onChange={(e) => setCorrectAnswer(e.target.value)}
                      placeholder="e.g. oop | object oriented, encapsulation, polymorphism"
                      className="w-full px-3 py-2 text-sm border border-neutral-200 rounded-xl bg-white text-neutral-900 focus:outline-none focus:border-neutral-950"
                    />
                  ) : type === 'CODING' ? (
                    <div className="space-y-3 bg-neutral-50 border border-neutral-200 rounded-xl p-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                          Default Language
                        </label>
                        <select
                          value={codingLanguage}
                          onChange={(e) => {
                            const lang = e.target.value as CodingLanguage;
                            setCodingLanguage(lang);
                            setCodingStarterCode(CODING_TEMPLATES[lang] || '');
                          }}
                          className="w-full px-3 py-1.5 text-xs border border-neutral-200 rounded-lg bg-white text-neutral-900"
                        >
                          <option value="javascript">JavaScript (Node.js)</option>
                          <option value="typescript">TypeScript</option>
                          <option value="python">Python 3</option>
                          <option value="java">Java (JDK 17)</option>
                          <option value="c">C (GCC)</option>
                          <option value="cpp">C++ (G++)</option>
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                            Function Name (optional)
                          </label>
                          <input
                            type="text"
                            value={codingFunctionName}
                            onChange={(e) => setCodingFunctionName(e.target.value)}
                            placeholder="e.g. solve (blank = stdin)"
                            className="w-full px-2.5 py-1.5 text-xs font-mono border border-neutral-200 rounded-lg bg-white text-neutral-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                            Required Logic (optional)
                          </label>
                          <input
                            type="text"
                            value={codingRequiredLogic}
                            onChange={(e) => setCodingRequiredLogic(e.target.value)}
                            placeholder="e.g. loop, recursion"
                            className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 rounded-lg bg-white text-neutral-900"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                          Starter Code (shown to candidate)
                        </label>
                        <CodeSandboxEditor
                          language={codingLanguage}
                          value={codingStarterCode}
                          height="180px"
                          onChange={(val) => setCodingStarterCode(val)}
                        />
                      </div>
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-semibold text-neutral-700">
                            Test Cases (stdin → expected stdout)
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              setCodingTestCases((prev) => [...prev, { input: '', expectedOutput: '' }])
                            }
                            className="text-[11px] font-bold text-[#0072B1] hover:underline cursor-pointer"
                          >
                            + Add Case
                          </button>
                        </div>
                        {codingTestCases.map((tc, tcIdx) => (
                          <div key={tcIdx} className="grid grid-cols-2 gap-2 items-center">
                            <input
                              type="text"
                              value={tc.input}
                              onChange={(e) =>
                                setCodingTestCases((prev) =>
                                  prev.map((item, i) =>
                                    i === tcIdx ? { ...item, input: e.target.value } : item
                                  )
                                )
                              }
                              placeholder={`Input ${tcIdx + 1} (stdin)`}
                              className="px-2.5 py-1.5 text-xs font-mono border border-neutral-200 rounded-lg bg-white text-neutral-900"
                            />
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={tc.expectedOutput}
                                onChange={(e) =>
                                  setCodingTestCases((prev) =>
                                    prev.map((item, i) =>
                                      i === tcIdx ? { ...item, expectedOutput: e.target.value } : item
                                    )
                                  )
                                }
                                placeholder={`Expected output ${tcIdx + 1}`}
                                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono border border-neutral-200 rounded-lg bg-white text-neutral-900"
                              />
                              {codingTestCases.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCodingTestCases((prev) => prev.filter((_, i) => i !== tcIdx))
                                  }
                                  className="text-rose-500 hover:text-rose-700 text-xs font-bold px-1 cursor-pointer"
                                >
                                  ×
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <input
                      type="text"
                      required
                      value={correctAnswer}
                      onChange={(e) => setCorrectAnswer(e.target.value)}
                      placeholder={type === 'NUMERIC' ? 'e.g. 42' : 'Exact expected text answer'}
                      className="w-full px-3 py-2 text-sm border border-neutral-200 rounded-xl bg-white text-neutral-900 focus:outline-none focus:border-neutral-950"
                    />
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-[#0072B1] hover:bg-[#005A8D] text-white text-sm font-bold transition-colors disabled:opacity-60 cursor-pointer"
              >
                {submitting
                  ? editingQuestionId
                    ? 'Saving Changes...'
                    : 'Adding Question...'
                  : editingQuestionId
                    ? 'Save Question Changes'
                    : 'Add Question to Exam'}
              </button>
            </form>

            {/* Bulk Document / Text Parser */}
            <div className="bg-white rounded-2xl border border-neutral-200 p-6 shadow-xs space-y-4">
              <h2 className="text-base font-bold text-neutral-950 flex items-center gap-2">
                <Upload className="w-4 h-4 text-[#0072B1]" />
                Bulk Import (PDF / DOCX / Text)
              </h2>
              <input
                type="file"
                accept=".pdf,.docx,.txt"
                onChange={(e) => setBulkFile(e.target.files?.[0] || null)}
                className="block w-full text-xs text-neutral-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-neutral-200 file:bg-neutral-100 file:text-neutral-900 file:font-semibold hover:file:bg-neutral-200"
              />
              <textarea
                rows={4}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={'Or paste numbered questions:\n1. What is 2+2?\nA) 3\nB) 4\nAnswer: B'}
                className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-xl bg-white text-neutral-900 focus:outline-none focus:border-neutral-950 font-mono"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleParseBulk}
                  disabled={parsing}
                  className="flex-1 py-2 px-3 rounded-xl bg-neutral-950 hover:bg-neutral-800 text-white text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {parsing ? 'Parsing...' : 'Parse Questions'}
                </button>
                {parsedPreview.length > 0 && (
                  <button
                    type="button"
                    onClick={handleBulkImport}
                    disabled={importing}
                    className="flex-1 py-2 px-3 rounded-xl bg-[#0072B1] hover:bg-[#005A8D] text-white text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {importing ? 'Importing...' : `Import All (${parsedPreview.length})`}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Right: Existing Questions List */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white rounded-2xl border border-neutral-200 p-6 shadow-xs">
              <h2 className="text-base font-bold text-neutral-950 flex items-center gap-2 mb-4">
                <FileText className="w-4 h-4 text-[#0072B1]" />
                Exam Questions ({questions.length})
              </h2>

              {questions.length === 0 ? (
                <div className="text-center py-12 border border-dashed border-neutral-200 rounded-xl">
                  <p className="text-sm font-semibold text-neutral-700">No questions added yet</p>
                  <p className="text-xs text-neutral-500 mt-1">
                    Use the form on the left to add questions or bulk import from a document.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {questions.map((q, idx) => {
                    const qId = q._id || q.id || String(idx);
                    return (
                      <div
                        key={qId}
                        className={`p-4 rounded-xl border space-y-2.5 transition-colors ${
                          editingQuestionId === qId
                            ? 'border-[#0072B1] ring-1 ring-[#0072B1] bg-[#EEF6FB]/40'
                            : 'border-neutral-200 bg-neutral-50/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 text-[11px] font-bold text-neutral-500">
                              <span className="px-2 py-0.5 rounded bg-neutral-950 text-white">Q{idx + 1}</span>
                              <span>{q.type}</span>
                              <span>•</span>
                              <span>{q.marks} Mark{q.marks === 1 ? '' : 's'}</span>
                              {q.category && (
                                <>
                                  <span>•</span>
                                  <span>{q.category}</span>
                                </>
                              )}
                            </div>
                            <p className="text-sm font-semibold text-neutral-950">{q.text}</p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStartEdit(q)}
                              className="p-1.5 rounded-lg text-neutral-400 hover:text-[#0072B1] hover:bg-[#EEF6FB] transition-colors cursor-pointer"
                              title="Edit question"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteQuestion(qId)}
                              className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Delete question"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {Array.isArray(q.options) && q.options.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                            {q.options.map((opt) => {
                              const isCorrect = Array.isArray(q.correctAnswer)
                                ? q.correctAnswer.includes(opt.id)
                                : String(q.correctAnswer) === String(opt.id);
                              return (
                                <div
                                  key={opt.id}
                                  className={`px-3 py-1.5 rounded-lg text-xs border flex items-center gap-2 ${
                                    isCorrect
                                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                                      : 'bg-white border-neutral-200 text-neutral-700'
                                  }`}
                                >
                                  <span className="font-bold">{opt.id}.</span>
                                  <span className="truncate">{opt.text}</span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {(!q.options || q.options.length === 0) && (
                          <div className="text-xs text-emerald-800 font-semibold">
                            {q.type === 'CODING' && typeof q.correctAnswer === 'object' && q.correctAnswer !== null ? (
                              <div className="space-y-1">
                                <p>
                                  Coding ({q.correctAnswer.language || 'javascript'}) •{' '}
                                  {Array.isArray(q.correctAnswer.testCases) ? q.correctAnswer.testCases.length : 0}{' '}
                                  Test Case(s)
                                </p>
                              </div>
                            ) : (
                              <p>Correct Answer: {String(q.correctAnswer)}</p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
