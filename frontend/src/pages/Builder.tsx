import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { StepsList } from '../components/StepsList';
import { FileExplorer } from '../components/FileExplorer';
import { TabView } from '../components/TabView';
import { CodeEditor } from '../components/CodeEditor';
import { PreviewFrame } from '../components/PreviewFrame';
import { Step, FileItem, StepType } from '../types';
import axios from 'axios';
import { BACKEND_URL } from '../config';
import { parseXml, decodeHtmlEntities } from '../steps';
import { useWebContainer } from '../hooks/useWebContainer';
import { Loader } from '../components/Loader';
import { FollowUpComposer } from '../components/FollowUpComposer';
import { createMountStructure } from '../lib/createMountStructure';

function apiPath(segment: string) {
  const s = segment.startsWith("/") ? segment : `/${segment}`;
  return BACKEND_URL ? `${BACKEND_URL}${s}` : s;
}

function formatApiError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    if (err.code === "ERR_NETWORK" || err.message === "Network Error") {
      return "Cannot reach the API (connection failed). Start the backend on port 3000 — from bolt.newer run: npm install && npm run dev";
    }
    const status = err.response?.status;
    const msg =
      (err.response?.data as { message?: string } | undefined)?.message ||
      err.response?.data;
    if (typeof msg === "string") return msg;
    return err.message || (status ? `Request failed (${status})` : "Request failed");
  }
  if (err instanceof Error) return err.message;
  return "Something went wrong";
}

export function Builder() {
  const location = useLocation();
  const { prompt } = location.state as { prompt: string };
  const [userPrompt, setPrompt] = useState("");
  const [llmMessages, setLlmMessages] = useState<{role: "user" | "assistant", content: string;}[]>([]);
  const [initLoading, setInitLoading] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const [templateSet, setTemplateSet] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const webcontainer = useWebContainer();

  const [currentStep, setCurrentStep] = useState(1);
  const [activeTab, setActiveTab] = useState<'code' | 'preview'>('code');
  const [selectedFile, setSelectedFile] = useState<FileItem | null>(null);
  
  const [steps, setSteps] = useState<Step[]>([]);

  const [files, setFiles] = useState<FileItem[]>([]);
  /** Incremented after each successful WebContainer mount so Preview can wait for the FS. */
  const [vfsEpoch, setVfsEpoch] = useState(0);

  useEffect(() => {
    let originalFiles = [...files];
    let updateHappened = false;
    steps.filter(({status}) => status === "pending").map(step => {
      updateHappened = true;
      if (step?.type === StepType.CreateFile) {
        let parsedPath = step.path?.split("/") ?? []; // ["src", "components", "App.tsx"]
        let currentFileStructure = [...originalFiles]; // {}
        let finalAnswerRef = currentFileStructure;
  
        let currentFolder = ""
        while(parsedPath.length) {
          currentFolder =  `${currentFolder}/${parsedPath[0]}`;
          let currentFolderName = parsedPath[0];
          parsedPath = parsedPath.slice(1);
  
          if (!parsedPath.length) {
            // final file
            let file = currentFileStructure.find(x => x.path === currentFolder)
            const sanitizedCode = decodeHtmlEntities(step.code);
            if (!file) {
              currentFileStructure.push({
                name: currentFolderName,
                type: 'file',
                path: currentFolder,
                content: sanitizedCode
              })
            } else {
              file.content = sanitizedCode;
            }
          } else {
            /// in a folder
            let folder = currentFileStructure.find(x => x.path === currentFolder)
            if (!folder) {
              // create the folder
              currentFileStructure.push({
                name: currentFolderName,
                type: 'folder',
                path: currentFolder,
                children: []
              })
            }
  
            currentFileStructure = currentFileStructure.find(x => x.path === currentFolder)!.children!;
          }
        }
        originalFiles = finalAnswerRef;
      }

    })

    if (updateHappened) {

      setFiles(originalFiles)
      setSteps(steps => steps.map((s: Step) => {
        return {
          ...s,
          status: "completed"
        }
        
      }))
    }
    console.log(files);
  }, [steps, files]);

  useEffect(() => {
    if (!webcontainer) return;

    const mountStructure = createMountStructure(files);
    let cancelled = false;

    void webcontainer.mount(mountStructure).then(() => {
      if (!cancelled) setVfsEpoch((e) => e + 1);
    });

    return () => {
      cancelled = true;
    };
  }, [files, webcontainer]);

  async function init() {
    setInitError(null);
    setInitLoading(true);
    setTemplateSet(false);
    try {
      const response = await axios.post(apiPath("/template"), {
        prompt: prompt.trim()
      });

      const { prompts, uiPrompts } = response.data;

      setSteps(
        parseXml(uiPrompts[0]).map((x: Step) => ({
          ...x,
          status: "pending"
        }))
      );

      const stepsResponse = await axios.post(apiPath("/chat"), {
        messages: [...prompts, prompt].map((content) => ({
          role: "user",
          content
        }))
      });

      setSteps((s) => [
        ...s,
        ...parseXml(stepsResponse.data.response).map((x) => ({
          ...x,
          status: "pending" as const
        }))
      ]);

      setLlmMessages(
        [...prompts, prompt].map((content) => ({
          role: "user" as const,
          content
        }))
      );
      setLlmMessages((x) => [
        ...x,
        { role: "assistant", content: stepsResponse.data.response }
      ]);
      setTemplateSet(true);
    } catch (e) {
      setInitError(formatApiError(e));
      setTemplateSet(false);
    } finally {
      setInitLoading(false);
    }
  }

  useEffect(() => {
    void init();
  }, []);

  return (
    <div className="min-h-screen bg-gray-900 flex flex-col">
      <header className="bg-gray-800 border-b border-gray-700 px-6 py-4">
        <h1 className="text-xl font-semibold text-gray-100">Website Builder</h1>
        <p className="text-sm text-gray-400 mt-1">Prompt: {prompt}</p>
        {initError && (
          <div className="mt-3 rounded-md border border-red-500/50 bg-red-950/40 px-3 py-2 text-sm text-red-200">
            <p>{initError}</p>
            <button
              type="button"
              onClick={() => void init()}
              className="mt-2 rounded bg-red-800 px-3 py-1 text-white hover:bg-red-700"
            >
              Retry
            </button>
          </div>
        )}
      </header>
      
      <div className="flex-1 overflow-hidden">
        <div className="h-full grid grid-cols-4 gap-6 p-6">
          <div className="col-span-1 space-y-6 overflow-auto">
            <div>
              <div className="max-h-[75vh] overflow-scroll">
                <StepsList
                  steps={steps}
                  currentStep={currentStep}
                  onStepClick={setCurrentStep}
                />
              </div>
              <div>
                {(initLoading || !templateSet) && !initError && <Loader />}
                {templateSet && !initError && (
                  <FollowUpComposer
                    value={userPrompt}
                    onChange={setPrompt}
                    loading={chatLoading}
                    error={chatError}
                    onSend={async () => {
                      const newMessage = {
                        role: "user" as const,
                        content: userPrompt.trim(),
                      };
                      if (!newMessage.content) return;

                      setChatError(null);
                      setChatLoading(true);
                      try {
                        const stepsResponse = await axios.post(apiPath("/chat"), {
                          messages: [...llmMessages, newMessage],
                        });

                        setLlmMessages((x) => [...x, newMessage]);
                        setLlmMessages((x) => [
                          ...x,
                          {
                            role: "assistant",
                            content: stepsResponse.data.response,
                          },
                        ]);

                        setSteps((s) => [
                          ...s,
                          ...parseXml(stepsResponse.data.response).map((x) => ({
                            ...x,
                            status: "pending" as const,
                          })),
                        ]);
                        setPrompt("");
                      } catch (e) {
                        setChatError(formatApiError(e));
                      } finally {
                        setChatLoading(false);
                      }
                    }}
                  />
                )}
              </div>
            </div>
          </div>
          <div className="col-span-1">
              <FileExplorer 
                files={files} 
                onFileSelect={setSelectedFile}
              />
            </div>
          <div className="col-span-2 bg-gray-900 rounded-lg shadow-lg p-4 h-[calc(100vh-8rem)]">
            <TabView activeTab={activeTab} onTabChange={setActiveTab} />
            <div className="h-[calc(100%-4rem)] min-h-0">
              <div className={activeTab === 'code' ? 'h-full min-h-0' : 'hidden'}>
                <CodeEditor file={selectedFile} />
              </div>
              <div className={activeTab === 'preview' ? 'h-full min-h-0 flex flex-col' : 'hidden'}>
                <PreviewFrame
                  webContainer={webcontainer}
                  files={files}
                  active={activeTab === 'preview'}
                  vfsEpoch={vfsEpoch}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}