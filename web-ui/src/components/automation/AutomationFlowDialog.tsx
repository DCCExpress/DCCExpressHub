import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Divider,
  Group,
  Modal,
  ScrollArea,
  Select,
  Stack,
  Switch,
  Tabs,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";

import {
  showNotification,
} from "@mantine/notifications";

import {
  IconAlertTriangle,
  IconDeviceFloppy,
  IconPlus,
  IconPlayerStop,
  IconRefresh,
  IconTrash,
} from "@tabler/icons-react";

import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  Background,
  BackgroundVariant,
  Controls,
  ConnectionLineType,
  MarkerType,
  ReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type ReactFlowInstance,
  type Viewport,
} from "@xyflow/react";

import "@xyflow/react/dist/style.css";
import "../../styles/automationFlow.css";

import i18next from "i18next";

import {
  createAutomationFlowId,
  createAutomationFlowPage,
  createEmptyAutomationFlowDocument,
  normalizeAutomationFlowDocument,
  isAutomationFlowInputNodeKind,
  type AutomationFlowDocument,
  type AutomationFlowEdge,
  type AutomationFlowNode,
  type AutomationFlowNodeData,
  type AutomationFlowNodeKind,
} from "../../domain/automationFlow";

import {
  loadAutomationFlow,
  saveAutomationFlow,
  FLOW_DOCUMENT_SAVED_CHANNEL,
} from "../../services/automationApi";

import {
  automationFlowNodeTypes,
} from "./AutomationFlowNode";
import AutomationFlowInspector from "./AutomationFlowInspector";
import AutomationFlowPalette, {
  flowDragType, paletteItem,
  createDefaultAutomationNodeData,
} from "./AutomationFlowPalette";
import {
  abortAutomationFlowPageExecutions,
} from "./useAutomationFlowRuntime";
import {
  useAutomationFlowExecution,
} from "./useAutomationFlowExecution";
import {
  useAutomationFlowPanelSizes,
} from "./useAutomationFlowPanelSizes";
import {
  AUTOMATION_FLOW_INJECT_EVENT,
  AUTOMATION_FLOW_NODE_COLLAPSE_EVENT,
  AUTOMATION_FLOW_NODE_COLLAPSED_CHANGE_EVENT,
  type AutomationFlowInjectEventDetail,
  type AutomationFlowNodeCollapseEventDetail,
  type AutomationFlowNodeCollapsedChangeEventDetail,
} from "./automationFlowEvents";

type AutomationFlowDialogProps = {
  opened: boolean;
  onClose: () => void;
  standalone?: boolean;
  initialPageId?: string | null;
  onSaved?: (
    document:
      AutomationFlowDocument
  ) => void;
};

function t(
  key: string,
  fallback: string
): string {
  return i18next.t(
    key,
    {
      defaultValue:
        fallback,
    }
  );
}

function mergePageNodes(
  document: AutomationFlowDocument,
  pageId: string,
  pageNodes: AutomationFlowNode[]
): AutomationFlowDocument {
  return {
    ...document,
    nodes: [
      ...document.nodes.filter(
        node =>
          node.data.pageId !==
          pageId
      ),
      ...pageNodes.map(
        node => ({
          ...node,
          data: {
            ...node.data,
            pageId,
          },
        })
      ),
    ],
  };
}

function mergePageEdges(
  document: AutomationFlowDocument,
  pageId: string,
  pageEdges: AutomationFlowEdge[]
): AutomationFlowDocument {
  const pageNodeIds =
    new Set(
      document.nodes
        .filter(
          node =>
            node.data.pageId ===
            pageId
        )
        .map(
          node =>
            node.id
        )
    );

  return {
    ...document,
    edges: [
      ...document.edges.filter(
        edge =>
          !pageNodeIds.has(
            edge.source
          ) &&
          !pageNodeIds.has(
            edge.target
          )
      ),
      ...pageEdges,
    ],
  };
}

function pageViewport(
  page:
    AutomationFlowDocument["pages"][number] |
    undefined
): Viewport {
  return {
    x:
      page?.viewportX ??
      0,
    y:
      page?.viewportY ??
      0,
    zoom:
      page?.viewportZoom ??
      1,
  };
}

export default function AutomationFlowDialog({
  opened,
  onClose,
  standalone = false,
  initialPageId,
  onSaved,
}: AutomationFlowDialogProps) {
  const [
    document,
    setDocument,
  ] =
    useState<AutomationFlowDocument>(
      () =>
        createEmptyAutomationFlowDocument()
    );

  const [
    selectedNodeId,
    setSelectedNodeId,
  ] =
    useState<string | null>(
      null
    );

  const [
    selectedEdgeId,
    setSelectedEdgeId,
  ] =
    useState<string | null>(
      null
    );

  const [
    loading,
    setLoading,
  ] =
    useState(false);

  const [
    saving,
    setSaving,
  ] =
    useState(false);

  const canvasRef =
    useRef<HTMLDivElement | null>(
      null
    );

  const flowInstanceRef =
    useRef<ReactFlowInstance | null>(
      null
    );

  const activePage =
    document.pages.find(
      page =>
        page.id ===
        document.activePageId
    ) ??
    document.pages[0];

  const activePageId =
    activePage?.id ??
    "";

  const activeNodes =
    useMemo(
      () =>
        document.nodes.filter(
          node =>
            node.data.pageId ===
            activePageId
        ),
      [
        document.nodes,
        activePageId,
      ]
    );

  const activeNodeIds =
    useMemo(
      () =>
        new Set(
          activeNodes.map(
            node =>
              node.id
          )
        ),
      [
        activeNodes,
      ]
    );

  const activeEdges =
    useMemo(
      () =>
        document.edges.filter(
          edge =>
            activeNodeIds.has(
              edge.source
            ) &&
            activeNodeIds.has(
              edge.target
            )
        ),
      [
        document.edges,
        activeNodeIds,
      ]
    );

  const displayEdges =
    useMemo(
      () =>
        activeEdges.map(
          edge => ({
            ...edge,
            type:
              "bezier",
            selected:
              edge.id ===
              selectedEdgeId,
          })
        ),
      [
        activeEdges,
        selectedEdgeId,
      ]
    );

  const selectedNode =
    selectedNodeId
      ? document.nodes.find(
          node =>
            node.id ===
            selectedNodeId
        ) ??
        null
      : null;

  const flowExecution = useAutomationFlowExecution({page: activePage, draft: document});

  const panelSizes =
    useAutomationFlowPanelSizes();

  useEffect(
    () => {
      if (!opened) {
        return;
      }

      const handleInject =
        (
          event: Event
        ): void => {
          const detail =
            (
              event as CustomEvent<
                AutomationFlowInjectEventDetail
              >
            ).detail;

          if (
            !detail ||
            detail.pageId !==
              activePageId ||
            flowExecution.execution
          ) {
            return;
          }

          void flowExecution.inject(detail.triggerNodeId);
        };

      window.addEventListener(
        AUTOMATION_FLOW_INJECT_EVENT,
        handleInject
      );

      return () => {
        window.removeEventListener(
          AUTOMATION_FLOW_INJECT_EVENT,
          handleInject
        );
      };
    },
    [
      opened,
      document,
      activePageId,
      flowExecution.execution,
      flowExecution.inject,
    ]
  );

  useEffect(
    () => {
      if (!opened) {
        return;
      }

      const handleCollapsePageNodes =
        (
          event: Event
        ): void => {
          const detail =
            (
              event as CustomEvent<
                AutomationFlowNodeCollapseEventDetail
              >
            ).detail;

          if (!detail) {
            return;
          }

          setDocument(
            current => ({
              ...current,
              nodes:
                current.nodes.map(
                  node =>
                    node.data.pageId ===
                    detail.pageId
                      ? {
                          ...node,
                          data: {
                            ...node.data,
                            collapsed:
                              detail.collapsed,
                          },
                        }
                      : node
                ),
            })
          );
        };

      const handleNodeCollapsedChange =
        (
          event: Event
        ): void => {
          const detail =
            (
              event as CustomEvent<
                AutomationFlowNodeCollapsedChangeEventDetail
              >
            ).detail;

          if (!detail) {
            return;
          }

          setDocument(
            current => ({
              ...current,
              nodes:
                current.nodes.map(
                  node =>
                    node.id ===
                      detail.nodeId &&
                    node.data.pageId ===
                      detail.pageId
                      ? {
                          ...node,
                          data: {
                            ...node.data,
                            collapsed:
                              detail.collapsed,
                          },
                        }
                      : node
                ),
            })
          );
        };

      window.addEventListener(
        AUTOMATION_FLOW_NODE_COLLAPSE_EVENT,
        handleCollapsePageNodes
      );

      window.addEventListener(
        AUTOMATION_FLOW_NODE_COLLAPSED_CHANGE_EVENT,
        handleNodeCollapsedChange
      );

      return () => {
        window.removeEventListener(
          AUTOMATION_FLOW_NODE_COLLAPSE_EVENT,
          handleCollapsePageNodes
        );

        window.removeEventListener(
          AUTOMATION_FLOW_NODE_COLLAPSED_CHANGE_EVENT,
          handleNodeCollapsedChange
        );
      };
    },
    [
      opened,
    ]
  );

  const load =
    useCallback(
      async () => {
        setLoading(true);

        try {
          const loaded =
            normalizeAutomationFlowDocument(
              await loadAutomationFlow()
            );

          const requestedPage =
            initialPageId &&
            loaded.pages.some(
              page =>
                page.id ===
                initialPageId
            )
              ? initialPageId
              : loaded.activePageId;

          setDocument({
            ...loaded,
            activePageId:
              requestedPage,
          });

          setSelectedNodeId(
            null
          );

          setSelectedEdgeId(
            null
          );
        } catch (error) {
          showNotification({
            color: "red",
            title:
              t(
                "ui.flowLoadFailed",
                "Flow load failed"
              ),
            message:
              error instanceof Error
                ? error.message
                : String(error),
          });
        } finally {
          setLoading(
            false
          );
        }
      },
      [
        initialPageId,
      ]
    );

  useEffect(
    () => {
      if (opened) {
        void load();
      }
    },
    [
      opened,
      load,
    ]
  );

  // Keep page enable switches synchronized without discarding unsaved node edits.
  useEffect(() => {
    if (!opened || typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(FLOW_DOCUMENT_SAVED_CHANNEL);
    channel.onmessage = () => {
      void loadAutomationFlow().then(latest => {
        setDocument(current => ({
          ...current,
          pages: current.pages.map(page => {
            const saved = latest.pages.find(item => item.id === page.id);
            return saved ? { ...page, enabled: saved.enabled } : page;
          }),
        }));
      }).catch(() => {});
    };
    return () => channel.close();
  }, [opened]);

  const save =
    async (): Promise<void> => {
      setSaving(
        true
      );

      try {
        const normalized =
          normalizeAutomationFlowDocument(
            document
          );
        // The main layout window owns the Enabled toggles. Never overwrite
        // them with an older copy from this independently opened editor.
        const latest = await loadAutomationFlow();
        const merged = {
          ...normalized,
          pages: normalized.pages.map(page => {
            const saved = latest.pages.find(item => item.id === page.id);
            return saved ? { ...page, enabled: saved.enabled } : page;
          }),
        };

        await saveAutomationFlow(
          merged
        );

        setDocument(
          merged
        );

        onSaved?.(
          merged
        );

        showNotification({
          color: "teal",
          title:
            t(
              "ui.flowSaved",
              "Flow saved"
            ),
          message:
            activePage?.name ??
            "",
        });
      } catch (error) {
        showNotification({
          color: "red",
          title:
            t(
              "ui.flowSaveFailed",
              "Flow save failed"
            ),
          message:
            error instanceof Error
              ? error.message
              : String(error),
        });
      } finally {
        setSaving(
          false
        );
      }
    };

  const setActivePage =
    (
      pageId: string
    ): void => {
      setDocument(
        current => ({
          ...current,
          activePageId:
            pageId,
        })
      );

      setSelectedNodeId(
        null
      );

      setSelectedEdgeId(
        null
      );
    };

  const addPage =
    (): void => {
      const page =
        createAutomationFlowPage(
          `${t(
            "ui.flowPage",
            "Page"
          )} ${document.pages.length + 1}`
        );

      setDocument(
        current => ({
          ...current,
          pages: [
            ...current.pages,
            page,
          ],
          activePageId:
            page.id,
        })
      );

      setSelectedNodeId(
        null
      );
    };

  const updateActivePage =
    (
      patch:
        Partial<
          AutomationFlowDocument["pages"][number]
        >
    ): void => {
      if (!activePage) {
        return;
      }

      setDocument(
        current => ({
          ...current,
          pages:
            current.pages.map(
              page =>
                page.id ===
                activePage.id
                  ? {
                      ...page,
                      ...patch,
                    }
                  : page
            ),
        })
      );
    };

  const changeActivePageEnabled = (enabled: boolean): void => {
    if (!activePage) return;
    const pageId = activePage.id;

    // Update this editor immediately, then persist only the Enabled flag.
    // This avoids overwriting unsaved graph edits from either window.
    updateActivePage({ enabled });
    if (!enabled) {
      abortAutomationFlowPageExecutions(
        pageId,
        "Visual flow page disabled."
      );
    }

    void (async () => {
      try {
        const latest = await loadAutomationFlow();
        await saveAutomationFlow({
          ...latest,
          pages: latest.pages.map(page =>
            page.id === pageId ? { ...page, enabled } : page
          ),
        });
      } catch (error) {
        showNotification({
          color: "red",
          title: t("ui.flowSaveFailed", "Flow save failed"),
          message: error instanceof Error ? error.message : String(error),
        });
        // Restore the persisted state if saving failed.
        try {
          const latest = await loadAutomationFlow();
          const saved = latest.pages.find(page => page.id === pageId);
          if (saved) {
            setDocument(current => ({
              ...current,
              pages: current.pages.map(page =>
                page.id === pageId ? { ...page, enabled: saved.enabled } : page
              ),
            }));
          }
        } catch { /* Keep existing editor content on load failure. */ }
      }
    })();
  };

  const deleteActivePage =
    (): void => {
      if (
        !activePage ||
        document.pages.length <=
          1
      ) {
        showNotification({
          color: "orange",
          title:
            t(
              "ui.flowCannotDeleteLastPage",
              "The last page cannot be deleted"
            ),
          message:
            "",
        });

        return;
      }

      if (
        !window.confirm(
          t(
            "ui.flowDeletePageConfirm",
            "Delete this automation page and all of its nodes?"
          )
        )
      ) {
        return;
      }

      const nextPages =
        document.pages.filter(
          page =>
            page.id !==
            activePage.id
        );

      const removedNodeIds =
        new Set(
          document.nodes
            .filter(
              node =>
                node.data.pageId ===
                activePage.id
            )
            .map(
              node =>
                node.id
            )
        );

      setDocument(
        current => ({
          ...current,
          pages:
            nextPages,
          activePageId:
            nextPages[0]!.id,
          nodes:
            current.nodes.filter(
              node =>
                node.data.pageId !==
                activePage.id
            ),
          edges:
            current.edges.filter(
              edge =>
                !removedNodeIds.has(
                  edge.source
                ) &&
                !removedNodeIds.has(
                  edge.target
                )
            ),
        })
      );

      setSelectedNodeId(
        null
      );

      setSelectedEdgeId(
        null
      );
    };

  const addNode =
    (
      kind: AutomationFlowNodeKind,
      drop?: { x: number; y: number }
    ): void => {
      if (!activePage) {
        return;
      }

      const canvasRect =
        canvasRef.current
          ?.getBoundingClientRect();

      const fallbackViewport =
        pageViewport(
          activePage
        );

      const fallbackCenter = {
        x:
          (
            (
              canvasRect?.width ??
              800
            ) /
              2 -
            fallbackViewport.x
          ) /
          fallbackViewport.zoom,
        y:
          (
            (
              canvasRect?.height ??
              600
            ) /
              2 -
            fallbackViewport.y
          ) /
          fallbackViewport.zoom,
      };

      const visibleCenter =
        (
          canvasRect &&
          flowInstanceRef.current
        )
          ? flowInstanceRef.current
              .screenToFlowPosition({
                x:
                  canvasRect.left +
                  canvasRect.width /
                    2,
                y:
                  canvasRect.top +
                  canvasRect.height /
                    2,
              })
          : fallbackCenter;

      const cascadeOffset =
        (
          activeNodes.length %
          5
        ) *
        18;

      const node:
        AutomationFlowNode = {
          id:
            createAutomationFlowId(
              kind
            ),
          type:
            "automationNode",
          position: {
            x: (drop?.x ?? visibleCenter.x + cascadeOffset) - 130,
            y: (drop?.y ?? visibleCenter.y + cascadeOffset) - 36,
          },
          data:
            createDefaultAutomationNodeData(
              kind,
              activePage.id
            ),
        };

      setDocument(
        current => ({
          ...current,
          nodes: [
            ...current.nodes,
            node,
          ],
        })
      );

      setSelectedNodeId(
        node.id
      );

      setSelectedEdgeId(
        null
      );
    };

  const onNodesChange =
    (
      changes:
        NodeChange<Node>[]
    ): void => {
      const next =
        applyNodeChanges(
          changes,
          activeNodes as Node[]
        ) as unknown as
          AutomationFlowNode[];

      setDocument(
        current =>
          mergePageNodes(
            current,
            activePageId,
            next
          )
      );
    };

  const onEdgesChange =
    (
      changes:
        EdgeChange<Edge>[]
    ): void => {
      const next =
        applyEdgeChanges(
          changes,
          activeEdges as Edge[]
        ) as unknown as
          AutomationFlowEdge[];

      setDocument(
        current =>
          mergePageEdges(
            current,
            activePageId,
            next
          )
      );
    };

  const onConnect =
    (
      connection:
        Connection
    ): void => {
      if (
        !connection.source ||
        !connection.target
      ) {
        return;
      }

      const source = activeNodes.find(n => n.id === connection.source);
      const target = activeNodes.find(n => n.id === connection.target);
      if (target?.data.kind === "debounce" && source && !isAutomationFlowInputNodeKind(source.data.kind)) {
        showNotification({ color: "orange", message: t("ui.flow_debounceLocation", "Connect Debounce directly to an input.") });
        return;
      }
      const port = connection.sourceHandle || "";
      if (activeEdges.some(edge => edge.source === connection.source && (edge.sourceHandle || "") === port)) {
        showNotification({color:"orange",message:t("ui.flow_oneConnection","Use Parallel for multiple outgoing connections.")});
        return;
      }
      const pending=[connection.target];
      const seen = new Set<string>();
      while (pending.length) {
        const id=pending.pop()!;
        if (id === connection.source) {
          showNotification({color:"red",message:t("ui.flow_cycle","Circular connections are not supported.")});
          return;
        }
        if (seen.has(id)) continue;
        seen.add(id);
        pending.push(...activeEdges.filter(e=>e.source===id).map(e=>e.target));
      }
      const next =
        addEdge(
          {
            ...connection,
            id:
              createAutomationFlowId(
                "edge"
              ),
            type:
              "bezier",
            markerEnd: {
              type:
                MarkerType.ArrowClosed,
            },
          },
          activeEdges as Edge[]
        ) as unknown as
          AutomationFlowEdge[];

      setDocument(
        current =>
          mergePageEdges(
            current,
            activePageId,
            next
          )
      );
      setSelectedEdgeId(
        null
      );
    };

  const onNodesDelete =
    (
      nodes:
        Node[]
    ): void => {
      const deleted =
        new Set(
          nodes.map(
            node =>
              node.id
          )
        );

      setDocument(
        current => ({
          ...current,
          edges:
            current.edges.filter(
              edge =>
                !deleted.has(
                  edge.source
                ) &&
                !deleted.has(
                  edge.target
                )
            ),
        })
      );

      if (
        selectedNodeId &&
        deleted.has(
          selectedNodeId
        )
      ) {
        setSelectedNodeId(
          null
        );
      }

      if (
        selectedEdgeId
      ) {
        const edge =
          activeEdges.find(
            item =>
              item.id ===
              selectedEdgeId
          );

        if (
          edge &&
          (
            deleted.has(
              edge.source
            ) ||
            deleted.has(
              edge.target
            )
          )
        ) {
          setSelectedEdgeId(
            null
          );
        }
      }
    };

  const deleteEdgeById =
    (
      edgeId:
        string
    ): void => {
      setDocument(
        current => ({
          ...current,
          edges:
            current.edges.filter(
              edge =>
                edge.id !==
                edgeId
            ),
        })
      );

      setSelectedEdgeId(
        current =>
          current ===
          edgeId
            ? null
            : current
      );
    };

  useEffect(
    () => {
      if (
        !opened ||
        !selectedEdgeId
      ) {
        return;
      }

      const handleDeleteKey =
        (
          event:
            KeyboardEvent
        ): void => {
          if (
            event.key !==
              "Delete" &&
            event.key !==
              "Backspace"
          ) {
            return;
          }

          const target =
            event.target as
              HTMLElement |
              null;

          if (
            target &&
            (
              target.tagName ===
                "INPUT" ||
              target.tagName ===
                "TEXTAREA" ||
              target.tagName ===
                "SELECT" ||
              target.isContentEditable
            )
          ) {
            return;
          }

          event.preventDefault();

          deleteEdgeById(
            selectedEdgeId
          );
        };

      window.addEventListener(
        "keydown",
        handleDeleteKey,
        true
      );

      return () => {
        window.removeEventListener(
          "keydown",
          handleDeleteKey,
          true
        );
      };
    },
    [
      opened,
      selectedEdgeId,
    ]
  );

  const updateSelectedNode =
    (
      patch:
        Partial<
          AutomationFlowNodeData
        >
    ): void => {
      if (!selectedNode) {
        return;
      }

      setDocument(
        current => ({
        ...current,
        edges: patch.switchRules ? current.edges.filter(edge =>
          edge.source !== selectedNode.id || edge.sourceHandle === "otherwise" ||
          patch.switchRules?.some(rule => rule.id === edge.sourceHandle)) : current.edges,
        nodes:
          current.nodes.map(
            node =>
              node.id ===
                selectedNode.id
                  ? {
                      ...node,
                      data: {
                        ...node.data,
                        ...patch,
                      },
                    }
                  : node
            ),
        })
      );
    };

  const deleteSelectedNode =
    (): void => {
      if (!selectedNode) {
        return;
      }

      const id =
        selectedNode.id;

      setDocument(
        current => ({
          ...current,
          nodes:
            current.nodes.filter(
              node =>
                node.id !==
                id
            ),
          edges:
            current.edges.filter(
              edge =>
                edge.source !==
                  id &&
                edge.target !==
                  id
            ),
        })
      );

      setSelectedNodeId(
        null
      );
    };

  const updateViewport =
    (
      viewport:
        Viewport
    ): void => {
      updateActivePage({
        viewportX:
          viewport.x,
        viewportY:
          viewport.y,
        viewportZoom:
          viewport.zoom,
      });
    };

  const editorContent = (
      <div className="automation-flow-dialog-body">
        <Stack
          gap="xs"
          h="100%"
          className="automation-flow-dialog-stack"
        >
          <Group
            justify="space-between"
            wrap="nowrap"
          >
            <Group
              gap="xs"
              wrap="nowrap"
            >
              <Button
                size="xs"
                leftSection={
                  <IconDeviceFloppy
                    size={15}
                  />
                }
                loading={
                  saving
                }
                onClick={
                  () =>
                    void save()
                }
              >
                {
                  t(
                    "ui.save",
                    "Save"
                  )
                }
              </Button>

              <Button
                size="xs"
                variant="light"
                leftSection={
                  <IconRefresh
                    size={15}
                  />
                }
                loading={
                  loading
                }
                onClick={
                  () =>
                    void load()
                }
              >
                {
                  t(
                    "ui.reload",
                    "Reload"
                  )
                }
              </Button>

              <Button
                size="xs"
                variant="light"
                color="red"
                leftSection={
                  <IconPlayerStop
                    size={15}
                  />
                }
                disabled={
                  flowExecution.execution ===
                  null
                }
                onClick={
                  flowExecution.stop
                }
              >
                {
                  t(
                    "ui.flowStop",
                    "STOP"
                  )
                }
              </Button>

              <Divider
                orientation="vertical"
              />

              <Button
                size="xs"
                variant="light"
                leftSection={
                  <IconPlus
                    size={15}
                  />
                }
                onClick={
                  addPage
                }
              >
                {
                  t(
                    "ui.flowAddPage",
                    "Add page"
                  )
                }
              </Button>

              <Tooltip
                label={
                  t(
                    "ui.flowDeletePage",
                    "Delete page"
                  )
                }
              >
                <ActionIcon
                  color="red"
                  variant="light"
                  disabled={
                    document.pages.length <=
                    1
                  }
                  onClick={
                    deleteActivePage
                  }
                >
                  <IconTrash
                    size={16}
                  />
                </ActionIcon>
              </Tooltip>
            </Group>

            {activePage && (
              <Group
                gap="xs"
                wrap="nowrap"
              >
                <TextInput
                  size="xs"
                  value={
                    activePage.name
                  }
                  onChange={
                    event =>
                      updateActivePage({
                        name:
                          event.currentTarget
                            .value,
                      })
                  }
                  w={220}
                />

                <Switch
                  size="sm"
                  checked={
                    activePage.enabled
                  }
                  label={
                    t(
                      "ui.enabled",
                      "Enabled"
                    )
                  }
                  onChange={event =>
                    changeActivePageEnabled(event.currentTarget.checked)
                  }
                />

              </Group>
            )}
          </Group>

          <Tabs
            value={
              activePageId
            }
            onChange={
              value => {
                if (value) {
                  setActivePage(
                    value
                  );
                }
              }
            }
            variant="outline"
            className="automation-flow-page-tabs"
          >
            <Tabs.List>
              {document.pages.map(
                page => (
                  <Tabs.Tab
                    key={
                      page.id
                    }
                    value={
                      page.id
                    }
                    rightSection={
                      page.enabled
                        ? null
                        : (
                          <Badge
                            size="xs"
                            color="gray"
                            variant="light"
                          >
                            OFF
                          </Badge>
                        )
                    }
                  >
                    {page.name}
                  </Tabs.Tab>
                )
              )}
            </Tabs.List>
          </Tabs>

          <div
            className="automation-flow-workspace"
            style={
              panelSizes.workspaceStyle
            }
          >
            <Card
              withBorder
              p="sm"
              className="automation-flow-sidebar"
            >
              <AutomationFlowPalette
                onAdd={
                  addNode
                }
              />
            </Card>

            <div
              className="automation-flow-splitter automation-flow-splitter-left"
              role="separator"
              aria-orientation="vertical"
              aria-label={
                t(
                  "ui.flowResizeNodePanel",
                  "Resize node panel"
                )
              }
              title={
                `${Math.round(panelSizes.leftWidth)} px · ${t(
                  "ui.flowDoubleClickReset",
                  "Double-click to reset"
                )}`
              }
              onPointerDown={
                event =>
                  panelSizes.beginResize(
                    "left",
                    event
                  )
              }
              onDoubleClick={
                () =>
                  panelSizes.resetWidth(
                    "left"
                  )
              }
            />

            <div
              ref={
                canvasRef
              }
              className="automation-flow-canvas"
            >
              {activePage && (
                <ReactFlow
                  key={
                    activePage.id
                  }
                  nodes={
                    activeNodes as Node[]
                  }
                  edges={
                    displayEdges as Edge[]
                  }
                  nodeTypes={
                    automationFlowNodeTypes
                  }
                  onDragOver={event => {
                    if (!event.dataTransfer.types.includes(flowDragType)) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "copy";
                  }}
                  onDrop={event => {
                    const item = paletteItem(event.dataTransfer.getData(flowDragType));
                    const instance = flowInstanceRef.current;
                    if (!item || !instance) return;
                    event.preventDefault();
                    event.stopPropagation();
                    addNode(item.kind, instance.screenToFlowPosition({
                      x: event.clientX, y: event.clientY,
                    }));
                  }}
                  onInit={
                    instance => {
                      flowInstanceRef.current =
                        instance;
                    }
                  }
                  onNodesChange={
                    onNodesChange
                  }
                  onEdgesChange={
                    onEdgesChange
                  }
                  onNodesDelete={
                    onNodesDelete
                  }
                  onConnect={
                    onConnect
                  }
                  onNodeClick={
                    (
                      _,
                      node
                    ) => {
                      setSelectedNodeId(
                        node.id
                      );

                      setSelectedEdgeId(
                        null
                      );
                    }
                  }
                  onEdgeClick={
                    (
                      _,
                      edge
                    ) => {
                      setSelectedNodeId(
                        null
                      );

                      setSelectedEdgeId(
                        edge.id
                      );
                    }
                  }
                  onEdgeDoubleClick={
                    (
                      event,
                      edge
                    ) => {
                      event.preventDefault();
                      event.stopPropagation();

                      deleteEdgeById(
                        edge.id
                      );
                    }
                  }
                  onPaneClick={
                    () => {
                      setSelectedNodeId(
                        null
                      );

                      setSelectedEdgeId(
                        null
                      );
                    }
                  }
                  onMoveEnd={
                    (
                      _,
                      viewport
                    ) =>
                      updateViewport(
                        viewport
                      )
                  }
                  defaultViewport={
                    pageViewport(
                      activePage
                    )
                  }
                  fitView={
                    activePage.viewportZoom ===
                    undefined
                  }
                  connectionLineType={
                    ConnectionLineType.Bezier
                  }
                  defaultEdgeOptions={{
                    type:
                      "bezier",
                    interactionWidth:
                      24,
                    markerEnd: {
                      type:
                        MarkerType.ArrowClosed,
                    },
                  }}
                  deleteKeyCode={[
                    "Backspace",
                    "Delete",
                  ]}
                  minZoom={0.2}
                  maxZoom={2.5}
                  proOptions={{
                    hideAttribution: true,
                  }}
                >
                  <Background
                    variant={
                      BackgroundVariant.Dots
                    }
                    gap={18}
                    size={1}
                  />
                  <Controls orientation="horizontal" showInteractive={false} />
                </ReactFlow>
              )}
            </div>

            <div
              className="automation-flow-splitter automation-flow-splitter-right"
              role="separator"
              aria-orientation="vertical"
              aria-label={
                t(
                  "ui.flowResizeInspectorPanel",
                  "Resize properties panel"
                )
              }
              title={
                `${Math.round(panelSizes.rightWidth)} px · ${t(
                  "ui.flowDoubleClickReset",
                  "Double-click to reset"
                )}`
              }
              onPointerDown={
                event =>
                  panelSizes.beginResize(
                    "right",
                    event
                  )
              }
              onDoubleClick={
                () =>
                  panelSizes.resetWidth(
                    "right"
                  )
              }
            />

            <Card
              withBorder
              p="sm"
              className="automation-flow-properties"
            >
              <AutomationFlowInspector
                node={
                  selectedNode
                }
                pageId={
                  activePageId
                }
                logs={
                  flowExecution.logs
                }
                onClearLogs={
                  flowExecution.clearLogs
                }
                onChangeNode={
                  updateSelectedNode
                }
                onDeleteNode={
                  deleteSelectedNode
                }
              />
            </Card>

          </div>
        </Stack>
      </div>
  );

  if (standalone) {
    return (
      <div style={{ height: "100dvh", padding: 10, display: "flex", flexDirection: "column" }}>
        {editorContent}
      </div>
    );
  }

  return (
    <Modal
      opened={
        opened
      }
      onClose={
        onClose
      }
      title={
        t(
          "ui.visualAutomationEditor",
          "Visual Automation Editor"
        )
      }
      fullScreen
      classNames={{
        header:
          "app-fullscreen-modal-header",
      }}
      closeOnEscape={
        false
      }
      closeOnClickOutside={
        false
      }
      styles={{
        body: {
          padding: 10,
        },
      }}
    >
      {editorContent}
    </Modal>
  );
}
