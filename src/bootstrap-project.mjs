// Look up Projects under the verified repository's owner, across all pages.
// Project titles are not unique, so never select the first match.
const projectsQuery = `query Projects($repo: ID!, $after: String) {
  node(id: $repo) {
    ... on Repository {
      owner {
        ... on ProjectV2Owner {
          id
          projectsV2(first: 100, after: $after) {
            nodes { id title closed viewerCanUpdate }
            pageInfo { hasNextPage endCursor }
          }
        }
      }
    }
  }
}`;

function* pages(fetchPage) {
  let after = null;
  const seen = new Set();
  while (true) {
    const page = fetchPage(after);
    if (!Array.isArray(page?.nodes) || typeof page.pageInfo?.hasNextPage !== "boolean") {
      throw new Error("Cannot verify Projects data. Check Projects access.");
    }
    yield page.nodes;
    if (!page.pageInfo.hasNextPage) return;
    after = page.pageInfo.endCursor;
    if (!after || seen.has(after)) throw new Error("Incomplete GitHub Projects listing.");
    seen.add(after);
  }
}

function findProject(client, title) {
  const matches = [];
  let ownerId;
  const projects = pages(after => {
    const data = client.graphql(projectsQuery, { repo: client.view.id, after });
    const owner = data.node?.owner;
    if (!owner?.id || (ownerId && ownerId !== owner.id)) {
      throw new Error("Cannot verify Project owner. Check Projects access.");
    }
    ownerId = owner.id;
    return owner.projectsV2;
  });
  for (const nodes of projects) {
    if (nodes.some(item => !item?.id)) throw new Error("Missing GitHub Project ID.");
    matches.push(...nodes.filter(item => item.title === title));
    if (matches.length > 1) throw new Error(`Ambiguous project title: ${title}.`);
  }
  const project = matches[0];
  if (project?.closed) throw new Error(`Project is closed: ${title}.`);
  if (project && !project.viewerCanUpdate) throw new Error(`No permission to update project: ${title}.`);
  return { ownerId, project };
}

function projectDetails(client, id) {
  const fields = new Set();
  let linked = false;
  let metadata;
  if (id) {
    const fieldPages = pages(after => {
      const { node } = client.graphql(`query ProjectFields($id: ID!, $after: String) {
        node(id: $id) {
          ... on ProjectV2 {
            readme shortDescription
            fields(first: 100, after: $after) {
              nodes { ... on ProjectV2FieldCommon { name } }
              pageInfo { hasNextPage endCursor }
            }
          }
        }
      }`, { id, after });
      metadata = node;
      return node?.fields;
    });
    for (const nodes of fieldPages) {
      for (const field of nodes) {
        if (!field?.name) throw new Error("Cannot verify project field name.");
        fields.add(field.name);
      }
    }
    const repoPages = pages(after => client.graphql(`query ProjectRepositories($id: ID!, $after: String) {
      node(id: $id) {
        ... on ProjectV2 {
          repositories(first: 100, after: $after) {
            nodes { id }
            pageInfo { hasNextPage endCursor }
          }
        }
      }
    }`, { id, after }).node?.repositories);
    for (const nodes of repoPages) {
      if (nodes.some(repo => !repo?.id)) throw new Error("Cannot verify linked repository ID.");
      if (nodes.some(repo => repo.id === client.view.id)) {
        linked = true;
        break;
      }
    }
  }
  return { fields, linked, metadata };
}

export function prepareProject(client, definition, add) {
  const { title, description, readme, fields } = definition;
  const { ownerId, project } = findProject(client, title);
  const repositoryId = client.view.id;
  let projectId = project?.id;
  const { fields: existing, linked, metadata } = projectDetails(client, projectId);

  if (!project) {
    add(`Create project ${title}`, () => {
      const result = client.graphql(`mutation Create($input: CreateProjectV2Input!) {
        createProjectV2(input: $input) { projectV2 { id } }
      }`, { input: { ownerId, title } });
      projectId = result.createProjectV2?.projectV2?.id;
      if (!projectId) throw new Error("GitHub did not return the new project ID.");
    });
  }
  if (metadata?.readme !== readme || metadata?.shortDescription !== description) {
    add(`Update project metadata for ${title}`, () => client.graphql(
      `mutation Update($input: UpdateProjectV2Input!) {
        updateProjectV2(input: $input) { projectV2 { id } }
      }`, { input: { projectId, title, readme, shortDescription: description } },
    ));
  }
  if (!linked) {
    add(`Link ${title} to ${client.repo}`, () => client.graphql(
      `mutation Link($input: LinkProjectV2ToRepositoryInput!) {
        linkProjectV2ToRepository(input: $input) { repository { id } }
      }`, { input: { projectId, repositoryId } },
    ));
  }
  for (const [name, options] of fields) {
    if (!options.length || existing.has(name)) continue;
    const singleSelectOptions = options.map(name => ({ name, color: "GRAY", description: "" }));
    add(`Create project field ${name} (${options.join(", ")})`, () => client.graphql(
      `mutation Field($input: CreateProjectV2FieldInput!) {
        createProjectV2Field(input: $input) { clientMutationId }
      }`, { input: { projectId, name, dataType: "SINGLE_SELECT", singleSelectOptions } },
    ));
  }
}
