CREATE TABLE `audit_log` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int,
	`action` varchar(100) NOT NULL,
	`entityType` varchar(50),
	`entityId` int,
	`changes` json,
	`createdAt` timestamp DEFAULT (now()),
	CONSTRAINT `audit_log_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `configuration` (
	`id` int AUTO_INCREMENT NOT NULL,
	`key` varchar(100) NOT NULL,
	`value` text,
	`category` varchar(50),
	`updatedAt` timestamp DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `configuration_id` PRIMARY KEY(`id`),
	CONSTRAINT `configuration_key_unique` UNIQUE(`key`)
);
--> statement-breakpoint
CREATE TABLE `cv_entries` (
	`id` int AUTO_INCREMENT NOT NULL,
	`memberId` int NOT NULL,
	`type` enum('Education','Position','Skill','Activity','Achievement') NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`organization` varchar(255),
	`startDate` timestamp,
	`endDate` timestamp,
	`isCurrent` boolean DEFAULT false,
	`order` int DEFAULT 0,
	`createdAt` timestamp DEFAULT (now()),
	CONSTRAINT `cv_entries_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `documents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`memberId` int NOT NULL,
	`type` enum('Membership Letter','Membership Card','Certificate','CV','Appointment Letter','Other') NOT NULL,
	`documentUrl` mediumtext NOT NULL,
	`documentKey` varchar(255) NOT NULL,
	`fileName` varchar(255),
	`generatedAt` timestamp DEFAULT (now()),
	`createdAt` timestamp DEFAULT (now()),
	CONSTRAINT `documents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `email_queue` (
	`id` int AUTO_INCREMENT NOT NULL,
	`recipientEmail` varchar(320) NOT NULL,
	`subject` varchar(255) NOT NULL,
	`emailType` varchar(50),
	`htmlBody` text,
	`status` enum('Pending','Sent','Permanent Failure') DEFAULT 'Pending',
	`retryCount` int DEFAULT 0,
	`maxRetries` int DEFAULT 3,
	`lastAttemptAt` timestamp,
	`sentAt` timestamp,
	`createdAt` timestamp DEFAULT (now()),
	CONSTRAINT `email_queue_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `governance_versions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`version` varchar(40) NOT NULL,
	`status` enum('draft','submitted','reviewed','presented','voted','approved','rejected','effective','superseded') NOT NULL DEFAULT 'draft',
	`supersedesVersionId` int,
	`effectiveFrom` timestamp,
	`effectiveTo` timestamp,
	`sourceDocument` varchar(500),
	`approvalDate` timestamp,
	`approvedBy` varchar(150),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `governance_versions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `lifecycle_cases` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`membershipId` varchar(50),
	`memberName` varchar(255),
	`action` enum('suspend','terminate','reinstate') NOT NULL,
	`reason` varchar(120) NOT NULL,
	`description` text,
	`status` enum('pending','approved','rejected','cancelled') NOT NULL DEFAULT 'pending',
	`evidence` json,
	`requestedByName` varchar(150),
	`requestedByEmail` varchar(320),
	`requestedAt` timestamp NOT NULL DEFAULT (now()),
	`decidedByName` varchar(150),
	`decidedByEmail` varchar(320),
	`decidedAt` timestamp,
	`decisionNotes` text,
	`effectiveDate` timestamp,
	`notificationQueued` boolean DEFAULT false,
	`timeline` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `lifecycle_cases_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `local_councils` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`shortCode` varchar(10) NOT NULL,
	`city` varchar(100),
	`university` varchar(255),
	`presidentId` int,
	`status` enum('Coordinator Institute','Candidate LC','Temporary LC','Permanent LC','Suspended','Archived') DEFAULT 'Candidate LC',
	`logoUrl` varchar(500),
	`createdAt` timestamp DEFAULT (now()),
	`updatedAt` timestamp DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `local_councils_id` PRIMARY KEY(`id`),
	CONSTRAINT `local_councils_shortCode_unique` UNIQUE(`shortCode`)
);
--> statement-breakpoint
CREATE TABLE `member_cards` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`version` int NOT NULL DEFAULT 0,
	`holderSignature` json DEFAULT ('{"dataUrl":null,"status":"none","submittedAt":null,"reviewedAt":null}'),
	`identitySnapshot` json,
	`reissueRequested` boolean DEFAULT false,
	`reissueRequestedAt` timestamp,
	`issuedAt` timestamp,
	`expiresAt` timestamp,
	`verificationToken` varchar(255),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `member_cards_id` PRIMARY KEY(`id`),
	CONSTRAINT `member_cards_userId_unique` UNIQUE(`userId`)
);
--> statement-breakpoint
CREATE TABLE `member_positions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`memberId` int NOT NULL,
	`positionId` int NOT NULL,
	`localCouncilId` int,
	`startDate` timestamp NOT NULL,
	`endDate` timestamp,
	`isCurrentPosition` boolean DEFAULT true,
	`createdAt` timestamp DEFAULT (now()),
	CONSTRAINT `member_positions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `membership_applications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`email` varchar(320) NOT NULL,
	`fullName` varchar(150) NOT NULL,
	`personalEmail` varchar(320),
	`contactNumber` varchar(25) NOT NULL,
	`age` int NOT NULL,
	`dateOfBirth` varchar(30) NOT NULL,
	`cnic` varchar(20) NOT NULL,
	`gender` varchar(30) NOT NULL,
	`cityOfResidence` varchar(100) NOT NULL,
	`address` varchar(500) NOT NULL,
	`reasonForJoining` varchar(2000) NOT NULL,
	`courseLevel` varchar(50) NOT NULL,
	`courseOfStudy` varchar(200) NOT NULL,
	`otherCourse` varchar(255),
	`yearOfStudy` varchar(100) NOT NULL,
	`institute` varchar(255) NOT NULL,
	`otherInstitute` varchar(255),
	`collegeRollNumber` varchar(100) NOT NULL,
	`discoverySources` json,
	`otherDiscoverySource` varchar(255),
	`paymentAccountName` varchar(255) NOT NULL,
	`graduationDate` varchar(30),
	`conflictOfInterest` varchar(2000) DEFAULT 'No',
	`conflictOrganization` varchar(255),
	`conflictRole` varchar(255),
	`recruitmentLocalCouncil` varchar(255),
	`recruitmentPosition` varchar(255),
	`motivationLetter` text,
	`planOfAction` text,
	`cvUrl` varchar(500),
	`profilePhotoUrl` varchar(500),
	`feeReceiptUrl` varchar(500),
	`cnicCopyUrl` varchar(500),
	`termsAccepted` boolean DEFAULT false,
	`undertakingAccepted` boolean DEFAULT false,
	`introductionAcknowledged` boolean DEFAULT false,
	`incompleteAcknowledgement` boolean DEFAULT false,
	`status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
	`membershipId` varchar(50),
	`reviewedBy` varchar(150),
	`reviewedAt` timestamp,
	`reviewNotes` text,
	`submittedAt` timestamp NOT NULL DEFAULT (now()),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `membership_applications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `opportunities` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text NOT NULL,
	`type` varchar(50),
	`startDate` timestamp,
	`endDate` timestamp,
	`applicationDeadline` timestamp,
	`localCouncilId` int,
	`createdById` int NOT NULL,
	`status` enum('Open','Closed','Completed') DEFAULT 'Open',
	`createdAt` timestamp DEFAULT (now()),
	CONSTRAINT `opportunities_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `opportunity_applications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`opportunityId` int NOT NULL,
	`memberId` int NOT NULL,
	`applicationText` text,
	`status` enum('Submitted','Under Review','Accepted','Rejected') DEFAULT 'Submitted',
	`appliedAt` timestamp DEFAULT (now()),
	CONSTRAINT `opportunity_applications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `policy_parameters` (
	`id` int AUTO_INCREMENT NOT NULL,
	`governanceVersionId` int NOT NULL,
	`key` varchar(100) NOT NULL,
	`value` json NOT NULL,
	`datatype` enum('string','number','boolean','json') NOT NULL DEFAULT 'string',
	`sourceClause` varchar(255),
	`description` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `policy_parameters_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `portal_snapshots` (
	`name` varchar(64) NOT NULL,
	`data` longtext NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `portal_snapshots_name` PRIMARY KEY(`name`)
);
--> statement-breakpoint
CREATE TABLE `positions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(255) NOT NULL,
	`level` enum('National','LC') NOT NULL,
	`category` varchar(100),
	`description` text,
	`createdAt` timestamp DEFAULT (now()),
	CONSTRAINT `positions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` int AUTO_INCREMENT NOT NULL,
	`openId` varchar(64) NOT NULL,
	`email` varchar(320) NOT NULL,
	`name` text,
	`cnic` varchar(15),
	`phone` varchar(20),
	`institution` varchar(255),
	`degree` varchar(100),
	`graduationYear` int,
	`localCouncilId` int,
	`discipline` varchar(100),
	`yearOfStudy` varchar(100),
	`localCouncil` varchar(255),
	`membershipStatus` enum('Pending','Active','Inactive','Suspended','Terminated','Alumni','Expired') DEFAULT 'Pending',
	`membershipId` varchar(50),
	`membershipStartDate` timestamp,
	`membershipEndDate` timestamp,
	`profilePhotoUrl` mediumtext,
	`bio` text,
	`loginMethod` varchar(64),
	`role` enum('user','admin','superadmin','official') DEFAULT 'user',
	`officialPosition` enum('president','vpi','vpe','vpa','vpcb','vpm','vpf','vpprc','supco','npo','norp','nora','nome','nore','neo','nowa','lc-president','lc-vpa','lc-vpf','lc-secretary','ci-coordinator','admin','superadmin','official'),
	`domain` varchar(100),
	`moduleAccess` json,
	`standingCommittee` varchar(50),
	`termStart` timestamp,
	`termEnd` timestamp,
	`affiliatedChapterId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`lastSignedIn` timestamp,
	`passwordHash` varchar(255),
	`passwordSetupRequired` boolean DEFAULT true,
	`setupTokenHash` varchar(255),
	`setupTokenExpiresAt` timestamp,
	`setupTokenUsedAt` timestamp,
	`active` boolean DEFAULT true,
	`sessionEpoch` int NOT NULL DEFAULT 0,
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_openId_unique` UNIQUE(`openId`),
	CONSTRAINT `users_cnic_unique` UNIQUE(`cnic`),
	CONSTRAINT `users_membershipId_unique` UNIQUE(`membershipId`)
);
--> statement-breakpoint
CREATE TABLE `votes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sessionId` int NOT NULL,
	`voterId` int NOT NULL,
	`voteOption` varchar(255) NOT NULL,
	`votedAt` timestamp DEFAULT (now()),
	CONSTRAINT `votes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `voting_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`startDate` timestamp NOT NULL,
	`endDate` timestamp NOT NULL,
	`createdById` int NOT NULL,
	`status` enum('Pending','Active','Closed') DEFAULT 'Pending',
	`results` json,
	`createdAt` timestamp DEFAULT (now()),
	CONSTRAINT `voting_sessions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `ccc_appeals` (
	`id` int AUTO_INCREMENT NOT NULL,
	`meetingId` int NOT NULL,
	`delegationId` int NOT NULL,
	`submissionId` int NOT NULL,
	`filedById` int NOT NULL,
	`grounds` text NOT NULL,
	`status` enum('filed','under_review','upheld','dismissed','overridden') NOT NULL DEFAULT 'filed',
	`filedAt` timestamp NOT NULL DEFAULT (now()),
	`deadlineAt` timestamp NOT NULL,
	`reviewedById` int,
	`reviewedAt` timestamp,
	`decision` text,
	`overrideMotionId` int,
	`overriddenAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `ccc_appeals_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `ccc_reports` (
	`id` int AUTO_INCREMENT NOT NULL,
	`meetingId` int NOT NULL,
	`type` enum('preliminary','final','supplemental') NOT NULL,
	`version` int DEFAULT 1,
	`title` varchar(255) NOT NULL,
	`content` text NOT NULL,
	`totalDelegations` int DEFAULT 0,
	`approvedDelegations` int DEFAULT 0,
	`rejectedDelegations` int DEFAULT 0,
	`pendingDelegations` int DEFAULT 0,
	`overriddenDelegations` int DEFAULT 0,
	`totalPlenaryVotes` int DEFAULT 0,
	`totalElectionVotes` int DEFAULT 0,
	`status` enum('draft','reviewed','adopted','published') NOT NULL DEFAULT 'draft',
	`authoredById` int,
	`reviewedById` int,
	`adoptedAt` timestamp,
	`adoptedByMotionId` int,
	`publishedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `ccc_reports_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `ccc_validation_checklist` (
	`id` int AUTO_INCREMENT NOT NULL,
	`submissionId` int NOT NULL,
	`meetingId` int NOT NULL,
	`membershipListValid` boolean,
	`membershipListNotes` text,
	`memberCountVerified` boolean,
	`declaredCount` int,
	`verifiedCount` int,
	`duesPaidCurrent` boolean,
	`debtAmount` int DEFAULT 0,
	`debtThreshold` int DEFAULT 2000,
	`financialDocumentsValid` boolean,
	`credentialFormComplete` boolean,
	`delegateListComplete` boolean,
	`resolutionAttached` boolean,
	`allDocumentsVerified` boolean,
	`organizationEligible` boolean,
	`organizationTypeValid` boolean,
	`delegateEligibilityVerified` boolean,
	`overallStatus` enum('pending','checks_passed','checks_failed','conditional','overridden') NOT NULL DEFAULT 'pending',
	`checkedById` int,
	`checkedAt` timestamp,
	`appealFiled` boolean DEFAULT false,
	`appealDeadline` timestamp,
	`appealDecision` varchar(50),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `ccc_validation_checklist_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `credential_submissions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`meetingId` int NOT NULL,
	`delegationId` int NOT NULL,
	`submittedById` int NOT NULL,
	`formVersion` varchar(50) DEFAULT '1.0',
	`organizationName` varchar(255) NOT NULL,
	`organizationType` varchar(50) NOT NULL,
	`headOfDelegationName` varchar(255),
	`delegateCount` int DEFAULT 0,
	`delegateList` json,
	`financialDeclaration` json,
	`documents` json,
	`status` enum('draft','submitted','under_review','revision_requested','resubmitted','approved','rejected','overridden') NOT NULL DEFAULT 'draft',
	`submittedAt` timestamp,
	`deadlineAt` timestamp,
	`reviewStartedAt` timestamp,
	`reviewCompletedAt` timestamp,
	`submissionNotes` text,
	`reviewerNotes` text,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `credential_submissions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `voting_cards` (
	`id` int AUTO_INCREMENT NOT NULL,
	`meetingId` int NOT NULL,
	`delegationId` int NOT NULL,
	`cardNumber` varchar(50) NOT NULL,
	`cardType` enum('plenary','election','both') DEFAULT 'both',
	`issuedAt` timestamp,
	`issuedBy` int,
	`plenaryVotes` int DEFAULT 0,
	`electionVotes` int DEFAULT 0,
	`status` enum('pending','issued','active','returned','revoked') NOT NULL DEFAULT 'pending',
	`returnedAt` timestamp,
	`returnedTo` int,
	`revokedAt` timestamp,
	`revokedReason` text,
	`deviceId` varchar(255),
	`sessionId` varchar(255),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `voting_cards_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `audit_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int,
	`actorEmail` varchar(320),
	`actorName` varchar(255),
	`action` varchar(100) NOT NULL,
	`category` varchar(50),
	`entityType` varchar(50),
	`entityId` int,
	`before` json,
	`after` json,
	`reason` text,
	`ipAddress` varchar(45),
	`userAgent` varchar(500),
	`correlationId` varchar(64),
	`scopeType` varchar(50),
	`scopeId` int,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `audit_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `feature_flags` (
	`id` int AUTO_INCREMENT NOT NULL,
	`key` varchar(100) NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`enabled` boolean NOT NULL DEFAULT false,
	`environment` varchar(50),
	`organizationId` int,
	`allowedRoles` json,
	`percentage` int DEFAULT 100,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `feature_flags_id` PRIMARY KEY(`id`),
	CONSTRAINT `feature_flags_key_unique` UNIQUE(`key`)
);
--> statement-breakpoint
CREATE TABLE `form_fields` (
	`id` int AUTO_INCREMENT NOT NULL,
	`formId` int NOT NULL,
	`name` varchar(100) NOT NULL,
	`label` varchar(255) NOT NULL,
	`type` enum('text','textarea','number','email','phone','date','select','multi_select','checkbox','radio','file','image','signature','divider','heading','paragraph') NOT NULL,
	`required` boolean DEFAULT false,
	`placeholder` varchar(255),
	`helpText` text,
	`defaultValue` varchar(500),
	`options` json,
	`validation` json,
	`conditions` json,
	`order` int NOT NULL,
	`group` varchar(100),
	`width` varchar(20) DEFAULT 'full',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `form_fields_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `form_submissions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`formId` int NOT NULL,
	`submittedBy` int,
	`entityType` varchar(50),
	`entityId` int,
	`data` json NOT NULL,
	`status` enum('submitted','reviewed','approved','rejected') NOT NULL DEFAULT 'submitted',
	`reviewedBy` int,
	`reviewedAt` timestamp,
	`reviewNotes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `form_submissions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `forms` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`version` int NOT NULL DEFAULT 1,
	`status` enum('draft','active','archived') NOT NULL DEFAULT 'draft',
	`usageType` varchar(50),
	`settings` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `forms_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `org_institutions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`shortName` varchar(100),
	`type` enum('medical_school','university','college','hospital','research_institute') NOT NULL,
	`city` varchar(100),
	`province` varchar(100),
	`country` varchar(100) DEFAULT 'Pakistan',
	`website` varchar(500),
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `org_institutions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `organizational_units` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`parentId` int,
	`name` varchar(255) NOT NULL,
	`shortCode` varchar(20),
	`type` enum('chapter','committee','project','task_force','working_group','delegation','division','department') NOT NULL,
	`status` enum('active','inactive','provisional','suspended','archived') NOT NULL DEFAULT 'active',
	`level` varchar(50),
	`city` varchar(100),
	`province` varchar(100),
	`country` varchar(100) DEFAULT 'Pakistan',
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `organizational_units_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `organizations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`shortName` varchar(50),
	`type` enum('national','regional','international','chapter','committee','project','task_force','working_group') NOT NULL,
	`parentId` int,
	`status` enum('active','inactive','archived') NOT NULL DEFAULT 'active',
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `organizations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `permissions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`key` varchar(100) NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`category` varchar(50),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `permissions_id` PRIMARY KEY(`id`),
	CONSTRAINT `permissions_key_unique` UNIQUE(`key`)
);
--> statement-breakpoint
CREATE TABLE `role_permissions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`roleId` int NOT NULL,
	`permissionId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `role_permissions_id` PRIMARY KEY(`id`),
	CONSTRAINT `rp_unique` UNIQUE(`roleId`,`permissionId`)
);
--> statement-breakpoint
CREATE TABLE `roles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`displayName` varchar(255) NOT NULL,
	`description` text,
	`scope` enum('global','org','chapter','committee','event','project') NOT NULL DEFAULT 'org',
	`isSystem` boolean DEFAULT false,
	`isDefault` boolean DEFAULT false,
	`hierarchyLevel` int DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `roles_id` PRIMARY KEY(`id`),
	CONSTRAINT `roles_name_unique` UNIQUE(`name`)
);
--> statement-breakpoint
CREATE TABLE `user_roles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`roleId` int NOT NULL,
	`scopeType` varchar(50),
	`scopeId` int,
	`startsAt` timestamp NOT NULL DEFAULT (now()),
	`expiresAt` timestamp,
	`assignedBy` int,
	`assignedAt` timestamp NOT NULL DEFAULT (now()),
	`active` boolean DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `user_roles_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `workflow_instances` (
	`id` int AUTO_INCREMENT NOT NULL,
	`workflowId` int NOT NULL,
	`entityType` varchar(50) NOT NULL,
	`entityId` int NOT NULL,
	`currentStageId` int,
	`status` enum('running','completed','rejected','cancelled','paused') NOT NULL DEFAULT 'running',
	`startedBy` int,
	`startedAt` timestamp NOT NULL DEFAULT (now()),
	`completedAt` timestamp,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `workflow_instances_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `workflow_stages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`workflowId` int NOT NULL,
	`name` varchar(255) NOT NULL,
	`type` enum('start','form','review','approval','parallel_approval','conditional','score','assignment','notification','timer','escalation','webhook','integration','generate_document','generate_certificate','payment','end') NOT NULL,
	`order` int NOT NULL,
	`config` json,
	`nextStageId` int,
	`conditions` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `workflow_stages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `workflow_tasks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`instanceId` int NOT NULL,
	`stageId` int NOT NULL,
	`assignedTo` int,
	`status` enum('pending','in_progress','completed','rejected','escalated','overdue') NOT NULL DEFAULT 'pending',
	`dueAt` timestamp,
	`completedAt` timestamp,
	`notes` text,
	`decision` varchar(100),
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `workflow_tasks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `workflows` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`entityType` varchar(50) NOT NULL,
	`version` int NOT NULL DEFAULT 1,
	`status` enum('draft','active','archived') NOT NULL DEFAULT 'draft',
	`config` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `workflows_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `approval_chains` (
	`id` int AUTO_INCREMENT NOT NULL,
	`pipelineId` int NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`steps` json,
	`overrideRole` varchar(100),
	`overrideRequiresReason` boolean DEFAULT true,
	`status` enum('draft','active','archived') NOT NULL DEFAULT 'draft',
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `approval_chains_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `form_builder_field_info` (
	`id` int AUTO_INCREMENT NOT NULL,
	`formFieldId` int NOT NULL,
	`extendedType` varchar(50),
	`ratingMax` int DEFAULT 5,
	`ratingStyle` varchar(30),
	`matrixRows` json,
	`matrixColumns` json,
	`matrixInputType` varchar(30),
	`addressFields` json,
	`addressCountryDefault` varchar(3),
	`rankingChoices` json,
	`rankingMinSelections` int,
	`rankingMaxSelections` int,
	`autocompleteSource` varchar(100),
	`autocompleteOptions` json,
	`autocompleteApiUrl` varchar(500),
	`currencyCode` varchar(3) DEFAULT 'PKR',
	`currencyMin` varchar(20),
	`currencyMax` varchar(20),
	`repeatingMinRows` int DEFAULT 0,
	`repeatingMaxRows` int,
	`repeatingGroupFields` json,
	`fileAcceptedTypes` json,
	`fileMaxSizeMb` int DEFAULT 10,
	`fileMaxCount` int DEFAULT 1,
	`richTextToolbar` json,
	`cssClasses` varchar(500),
	`containerWidth` varchar(30),
	`showLabel` boolean DEFAULT true,
	`readOnly` boolean DEFAULT false,
	`hidden` boolean DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `form_builder_field_info_id` PRIMARY KEY(`id`),
	CONSTRAINT `form_builder_field_info_formFieldId_unique` UNIQUE(`formFieldId`)
);
--> statement-breakpoint
CREATE TABLE `form_pipelines` (
	`id` int AUTO_INCREMENT NOT NULL,
	`formId` int NOT NULL,
	`workflowId` int,
	`name` varchar(255) NOT NULL,
	`description` text,
	`status` enum('draft','active','archived') NOT NULL DEFAULT 'draft',
	`triggerOnSubmission` boolean DEFAULT true,
	`triggerOnStatusChange` boolean DEFAULT false,
	`triggerStatusFilter` varchar(50),
	`fieldMapping` json,
	`documentTemplateId` int,
	`documentOutputFormat` varchar(20),
	`documentNamingPattern` varchar(200),
	`notifyOnSubmission` boolean DEFAULT true,
	`notifyOnCompletion` boolean DEFAULT true,
	`notifyOnRejection` boolean DEFAULT true,
	`notificationRecipients` json,
	`organizationId` int,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `form_pipelines_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `form_templates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`category` varchar(100),
	`formDefinition` json,
	`isSystem` boolean DEFAULT false,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `form_templates_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `form_validation_rules` (
	`id` int AUTO_INCREMENT NOT NULL,
	`formId` int NOT NULL,
	`formFieldId` int,
	`name` varchar(255) NOT NULL,
	`type` enum('field_level','cross_field','custom_regex','api_lookup','database_check','conditional') NOT NULL,
	`config` json,
	`errorMessage` text,
	`severity` enum('error','warning','info') DEFAULT 'error',
	`enabled` boolean DEFAULT true,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `form_validation_rules_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `form_versions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`formId` int NOT NULL,
	`versionNumber` int NOT NULL,
	`snapshot` json NOT NULL,
	`changeDescription` text,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `form_versions_id` PRIMARY KEY(`id`),
	CONSTRAINT `fv_unique_version` UNIQUE(`formId`,`versionNumber`)
);
--> statement-breakpoint
CREATE TABLE `pipeline_instances` (
	`id` int AUTO_INCREMENT NOT NULL,
	`pipelineId` int NOT NULL,
	`formSubmissionId` int NOT NULL,
	`workflowInstanceId` int,
	`status` enum('pending','validating','processing','awaiting_approval','approved','rejected','needs_revision','generating_document','completed','failed','cancelled') NOT NULL DEFAULT 'pending',
	`currentStep` int DEFAULT 1,
	`totalSteps` int,
	`steps` json,
	`approvalChain` json,
	`generatedDocumentId` int,
	`documentUrl` varchar(500),
	`lastError` text,
	`retryCount` int DEFAULT 0,
	`startedAt` timestamp NOT NULL DEFAULT (now()),
	`completedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `pipeline_instances_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `governance_amendments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`documentId` int NOT NULL,
	`proposalId` varchar(100) NOT NULL,
	`type` enum('bylaw_change','constitutional_amendment','editorial','suspension') NOT NULL,
	`proposedByType` varchar(50),
	`proposedById` int,
	`proposerNames` text,
	`title` varchar(500) NOT NULL,
	`description` text,
	`affectedClauses` json,
	`oldText` text,
	`proposedText` text,
	`legalImpact` text,
	`governanceImpact` text,
	`operationalImpact` text,
	`financialImpact` text,
	`implementationImpact` text,
	`status` enum('draft','submitted','under_review','agenda_placed','debating','voting','adopted','rejected','effective','superseded','withdrawn') NOT NULL DEFAULT 'draft',
	`submittedAt` timestamp,
	`deadline` timestamp,
	`votedAt` timestamp,
	`effectiveAt` timestamp,
	`voteResult` json,
	`createdBy` int,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `governance_amendments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `governance_clauses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`documentId` int NOT NULL,
	`clauseId` varchar(100) NOT NULL,
	`title` varchar(500) NOT NULL,
	`content` text NOT NULL,
	`section` varchar(50),
	`subsection` varchar(50),
	`clauseNumber` varchar(50),
	`version` int NOT NULL DEFAULT 1,
	`status` enum('active','superseded','suspended','expired') NOT NULL DEFAULT 'active',
	`effectiveFrom` timestamp,
	`effectiveUntil` timestamp,
	`supersededByClauseId` int,
	`sourcePage` int,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `governance_clauses_id` PRIMARY KEY(`id`),
	CONSTRAINT `gc_unique_clause_ver` UNIQUE(`clauseId`,`version`)
);
--> statement-breakpoint
CREATE TABLE `governance_decisions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`decisionId` varchar(100) NOT NULL,
	`type` varchar(50) NOT NULL,
	`meetingId` int,
	`meetingType` varchar(50),
	`title` varchar(500) NOT NULL,
	`description` text,
	`motionId` int,
	`amendmentId` int,
	`proposedByType` varchar(50),
	`proposedById` int,
	`voteResult` json,
	`governanceVersion` varchar(50),
	`decidedAt` timestamp NOT NULL,
	`effectiveAt` timestamp,
	`expiresAt` timestamp,
	`documents` json,
	`auditHash` varchar(256),
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `governance_decisions_id` PRIMARY KEY(`id`),
	CONSTRAINT `governance_decisions_decisionId_unique` UNIQUE(`decisionId`)
);
--> statement-breakpoint
CREATE TABLE `governance_documents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(255) NOT NULL,
	`type` enum('constitution','bylaws','iog','policy','annex','regulation') NOT NULL,
	`version` varchar(50) NOT NULL,
	`status` enum('draft','proposed','under_review','submitted','approved','effective','superseded','suspended','expired','rejected','archived') NOT NULL DEFAULT 'draft',
	`effectiveFrom` timestamp,
	`effectiveUntil` timestamp,
	`approvedBy` varchar(255),
	`approvalMeeting` varchar(255),
	`approvalDecision` varchar(255),
	`sourceDocument` varchar(500),
	`integrityHash` varchar(256),
	`createdBy` int,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `governance_documents_id` PRIMARY KEY(`id`),
	CONSTRAINT `gd_unique_version` UNIQUE(`type`,`version`)
);
--> statement-breakpoint
CREATE TABLE `governance_parameters` (
	`id` int AUTO_INCREMENT NOT NULL,
	`key` varchar(200) NOT NULL,
	`value` json NOT NULL,
	`dataType` varchar(20) NOT NULL DEFAULT 'number',
	`category` varchar(50),
	`description` text,
	`sourceClause` varchar(100),
	`governanceVersion` varchar(50) NOT NULL,
	`effectiveFrom` timestamp,
	`effectiveUntil` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `governance_parameters_id` PRIMARY KEY(`id`),
	CONSTRAINT `governance_parameters_key_unique` UNIQUE(`key`)
);
--> statement-breakpoint
CREATE TABLE `governance_rules` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clauseId` int NOT NULL,
	`ruleType` varchar(50) NOT NULL,
	`ruleKey` varchar(200) NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`parameters` json NOT NULL,
	`version` int NOT NULL DEFAULT 1,
	`status` enum('active','superseded','suspended') NOT NULL DEFAULT 'active',
	`effectiveFrom` timestamp,
	`effectiveUntil` timestamp,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `governance_rules_id` PRIMARY KEY(`id`),
	CONSTRAINT `gr_unique_rule_ver` UNIQUE(`ruleKey`,`version`)
);
--> statement-breakpoint
CREATE TABLE `governance_suspensions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clauseId` int NOT NULL,
	`clauseIdentifier` varchar(100) NOT NULL,
	`proposalId` varchar(100),
	`proposedByType` varchar(50),
	`proposedById` int,
	`proposerNames` text,
	`reasonNotObserved` text,
	`reasonSuspensionNeeded` text,
	`expectedSolution` text,
	`writtenJustification` text,
	`status` enum('proposed','voting','suspended','resumed','expired') NOT NULL DEFAULT 'proposed',
	`suspendedAt` timestamp,
	`expiresAt` timestamp,
	`resumedAt` timestamp,
	`voteResult` json,
	`decisionId` varchar(100),
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `governance_suspensions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `agenda_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sessionId` int NOT NULL,
	`order` int NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`type` enum('regular','urgent','procedural','election','report','financial') NOT NULL DEFAULT 'regular',
	`proposedById` int NOT NULL,
	`status` enum('proposed','approved','tabled','discussed','decided','withdrawn') NOT NULL DEFAULT 'proposed',
	`timeAllotted` int,
	`timeUsed` int DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `agenda_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `ballots` (
	`id` int AUTO_INCREMENT NOT NULL,
	`electionId` int NOT NULL,
	`voterHash` varchar(64) NOT NULL,
	`encryptedBallot` text NOT NULL,
	`iv` varchar(32) NOT NULL,
	`method` varchar(50) NOT NULL,
	`castAt` timestamp NOT NULL DEFAULT (now()),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `ballots_id` PRIMARY KEY(`id`),
	CONSTRAINT `bl_unique_vote` UNIQUE(`electionId`,`voterHash`)
);
--> statement-breakpoint
CREATE TABLE `candidates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`electionId` int NOT NULL,
	`userId` int NOT NULL,
	`position` varchar(255),
	`nominationData` json,
	`status` enum('nominated','verified','approved','withdrawn','disqualified') NOT NULL DEFAULT 'nominated',
	`endorsements` json,
	`nominationDate` timestamp NOT NULL DEFAULT (now()),
	`verifiedAt` timestamp,
	`verifiedBy` int,
	`disqualificationReason` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `candidates_id` PRIMARY KEY(`id`),
	CONSTRAINT `cd_unique_nom` UNIQUE(`electionId`,`userId`)
);
--> statement-breakpoint
CREATE TABLE `election_disputes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`electionId` int NOT NULL,
	`filedBy` int NOT NULL,
	`type` enum('recount','eligibility','process','result') NOT NULL,
	`description` text NOT NULL,
	`evidence` text,
	`status` enum('filed','under_review','resolved','dismissed') NOT NULL DEFAULT 'filed',
	`resolution` text,
	`resolvedAt` timestamp,
	`resolvedBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `election_disputes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `election_results` (
	`id` int AUTO_INCREMENT NOT NULL,
	`electionId` int NOT NULL,
	`position` varchar(255),
	`totalVotes` int NOT NULL DEFAULT 0,
	`totalEligible` int NOT NULL DEFAULT 0,
	`turnout` decimal(5,2),
	`results` json NOT NULL,
	`method` varchar(50) NOT NULL,
	`certifiedAt` timestamp,
	`certifiedBy` int,
	`publishedAt` timestamp,
	`rounds` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `election_results_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `elections` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`title` varchar(255) NOT NULL,
	`description` text,
	`type` enum('presidential','board','national_team','regional','chapter','committee','referendum','supco','nga_officer') NOT NULL,
	`status` enum('draft','published','nominations_open','nominations_closed','campaigning','voting_active','counting','disputes','certified','published_results','archived') NOT NULL DEFAULT 'draft',
	`nominationsStart` timestamp,
	`nominationsEnd` timestamp,
	`campaignStart` timestamp,
	`campaignEnd` timestamp,
	`votingStart` timestamp NOT NULL,
	`votingEnd` timestamp NOT NULL,
	`disputeEnd` timestamp,
	`votingMethod` json NOT NULL,
	`eligibilityCriteria` json,
	`nominationConfig` json,
	`resultConfig` json,
	`createdById` int,
	`electionCommitteeIds` json,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `elections_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `motions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sessionId` int NOT NULL,
	`agendaItemId` int,
	`type` enum('main','amendment','procedural','point_of_order','closure','adjournment') NOT NULL,
	`text` text NOT NULL,
	`proposedById` int NOT NULL,
	`secondedById` int,
	`status` enum('proposed','seconded','under_debate','voting','adopted','rejected','withdrawn') NOT NULL DEFAULT 'proposed',
	`amendmentTo` int,
	`amendmentPosition` enum('before','after','replace'),
	`proposedAt` timestamp NOT NULL DEFAULT (now()),
	`secondedAt` timestamp,
	`debateStartedAt` timestamp,
	`decidedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `motions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `plenary_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`title` varchar(255) NOT NULL,
	`description` text,
	`type` enum('regular','special','emergency','annual') NOT NULL,
	`status` enum('proposed','scheduled','in_progress','suspended','adjourned','completed') NOT NULL DEFAULT 'proposed',
	`scheduledStart` timestamp NOT NULL,
	`scheduledEnd` timestamp NOT NULL,
	`actualStart` timestamp,
	`actualEnd` timestamp,
	`chairId` int NOT NULL,
	`secretaryId` int NOT NULL,
	`quorumRequired` int DEFAULT 50,
	`quorumMet` boolean DEFAULT false,
	`membersPresent` int DEFAULT 0,
	`totalEligibleVoters` int DEFAULT 0,
	`rules` json NOT NULL,
	`createdById` int,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `plenary_sessions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `plenary_votes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sessionId` int NOT NULL,
	`motionId` int NOT NULL,
	`method` varchar(50) NOT NULL,
	`totalEligible` int NOT NULL,
	`totalVoted` int NOT NULL,
	`quorumMet` boolean NOT NULL,
	`votes` json,
	`result` json NOT NULL,
	`startedAt` timestamp NOT NULL DEFAULT (now()),
	`endedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `plenary_votes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `points_of_order` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sessionId` int NOT NULL,
	`raisedById` int NOT NULL,
	`motionId` int,
	`type` enum('order','relevance','quorum','division','appeal') NOT NULL,
	`text` text NOT NULL,
	`rulingBy` int,
	`ruling` enum('sustained','overruled'),
	`rulingText` text,
	`appealed` boolean DEFAULT false,
	`appealResult` enum('upheld','reversed'),
	`raisedAt` timestamp NOT NULL DEFAULT (now()),
	`ruledAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `points_of_order_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `resolutions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sessionId` int NOT NULL,
	`motionId` int NOT NULL,
	`number` varchar(50) NOT NULL,
	`title` varchar(255) NOT NULL,
	`text` text NOT NULL,
	`status` enum('draft','adopted','rejected','published','implemented') NOT NULL DEFAULT 'draft',
	`adoptedAt` timestamp,
	`assignedTo` int,
	`implementationDeadline` timestamp,
	`implementationNotes` text,
	`implementedAt` timestamp,
	`publishedAt` timestamp,
	`publishedIn` varchar(255),
	`supersedesResolutionId` int,
	`supersededByResolutionId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `resolutions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `speaker_entries` (
	`id` int AUTO_INCREMENT NOT NULL,
	`listId` int NOT NULL,
	`userId` int NOT NULL,
	`scheduledOrder` int NOT NULL,
	`speakingFor` enum('pro','con','neutral') DEFAULT 'neutral',
	`startTime` timestamp,
	`endTime` timestamp,
	`timeUsed` int DEFAULT 0,
	`timeLimit` int DEFAULT 300,
	`status` enum('scheduled','speaking','completed','skipped') DEFAULT 'scheduled',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `speaker_entries_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `speaker_lists` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sessionId` int NOT NULL,
	`motionId` int,
	`isOpen` boolean DEFAULT true,
	`closedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `speaker_lists_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `api_keys` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`keyHash` varchar(255) NOT NULL,
	`keyPrefix` varchar(20) NOT NULL,
	`userId` int NOT NULL,
	`permissions` json,
	`rateLimit` int DEFAULT 1000,
	`status` enum('active','revoked','expired') DEFAULT 'active',
	`expiresAt` timestamp,
	`lastUsedAt` timestamp,
	`usageCount` int DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `api_keys_id` PRIMARY KEY(`id`),
	CONSTRAINT `api_keys_keyHash_unique` UNIQUE(`keyHash`)
);
--> statement-breakpoint
CREATE TABLE `api_usage_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`apiKeyId` int NOT NULL,
	`method` varchar(10) NOT NULL,
	`path` varchar(500) NOT NULL,
	`statusCode` int,
	`responseTime` int,
	`ipAddress` varchar(45),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `api_usage_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `consent_records` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`consentType` varchar(100) NOT NULL,
	`granted` boolean NOT NULL,
	`version` varchar(20),
	`policyUrl` varchar(500),
	`ipAddress` varchar(45),
	`userAgent` varchar(500),
	`revokedAt` timestamp,
	`expiresAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `consent_records_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `institutions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`shortCode` varchar(20),
	`type` enum('medical_college','university','college','nursing_school','allied_health','other') DEFAULT 'medical_college',
	`city` varchar(100),
	`province` varchar(100),
	`country` varchar(100) DEFAULT 'Pakistan',
	`website` varchar(500),
	`contactEmail` varchar(320),
	`contactPhone` varchar(20),
	`address` text,
	`logoUrl` varchar(500),
	`status` enum('active','inactive','pending_recognition') DEFAULT 'active',
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `institutions_id` PRIMARY KEY(`id`),
	CONSTRAINT `institutions_shortCode_unique` UNIQUE(`shortCode`)
);
--> statement-breakpoint
CREATE TABLE `integrations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`type` varchar(50) NOT NULL,
	`provider` varchar(100),
	`status` enum('active','inactive','error','pending_config') DEFAULT 'pending_config',
	`config` json,
	`credentials` json,
	`webhookUrl` varchar(500),
	`lastSyncAt` timestamp,
	`errorLog` text,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `integrations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `member_onboarding_progress` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`taskId` int NOT NULL,
	`status` enum('pending','in_progress','completed','skipped') DEFAULT 'pending',
	`completedAt` timestamp,
	`notes` text,
	`verifiedBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `member_onboarding_progress_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `membership_workflow_applications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`institutionId` int,
	`localCouncilId` int,
	`status` enum('draft','submitted','under_review','documents_pending','verified','approved','activated','rejected','withdrawn','expired') DEFAULT 'draft',
	`applicantName` varchar(255),
	`applicantEmail` varchar(320),
	`degree` varchar(100),
	`graduationYear` int,
	`discipline` varchar(100),
	`studentId` varchar(50),
	`documents` json,
	`reviewNotes` text,
	`reviewedBy` int,
	`reviewedAt` timestamp,
	`decisionAt` timestamp,
	`rejectionReason` text,
	`membershipType` varchar(50),
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `membership_workflow_applications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `onboarding_tasks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`category` varchar(50),
	`required` boolean DEFAULT true,
	`order` int DEFAULT 0,
	`membershipType` varchar(50),
	`status` enum('active','inactive') DEFAULT 'active',
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `onboarding_tasks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `privacy_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`profileVisibility` enum('public','members_only','leadership_only','private') DEFAULT 'members_only',
	`showEmail` boolean DEFAULT false,
	`showPhone` boolean DEFAULT false,
	`showInstitution` boolean DEFAULT true,
	`showChapter` boolean DEFAULT true,
	`showActivityHistory` boolean DEFAULT true,
	`showSkills` boolean DEFAULT true,
	`allowDirectorySearch` boolean DEFAULT true,
	`allowContactFromMembers` boolean DEFAULT true,
	`allowContactFromLeadership` boolean DEFAULT true,
	`showInPublicVerification` boolean DEFAULT true,
	`dataRetentionConsent` boolean DEFAULT true,
	`marketingConsent` boolean DEFAULT false,
	`analyticsConsent` boolean DEFAULT false,
	`customSettings` json,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `privacy_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `privacy_settings_userId_unique` UNIQUE(`userId`)
);
--> statement-breakpoint
CREATE TABLE `saved_filters` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`name` varchar(100) NOT NULL,
	`entityType` varchar(50) NOT NULL,
	`filters` json NOT NULL,
	`columns` json,
	`sortBy` varchar(100),
	`sortOrder` enum('asc','desc') DEFAULT 'asc',
	`isDefault` boolean DEFAULT false,
	`isShared` boolean DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `saved_filters_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `activities` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`title` varchar(255) NOT NULL,
	`description` text,
	`type` varchar(50) NOT NULL,
	`category` varchar(50),
	`status` enum('draft','submitted','under_review','approved','rejected','preparation','registration_open','registration_closed','in_progress','reporting','evaluation','completed','cancelled') NOT NULL DEFAULT 'draft',
	`activityLevel` enum('local','national','regional','international') DEFAULT 'local',
	`standingCommittee` varchar(50),
	`coordinators` json,
	`startDate` timestamp,
	`endDate` timestamp,
	`registrationDeadline` timestamp,
	`reportingDeadline` timestamp,
	`venue` varchar(500),
	`city` varchar(100),
	`mode` enum('in_person','online','hybrid') DEFAULT 'in_person',
	`budget` int,
	`actualCost` int,
	`budgetApprovedBy` int,
	`budgetApprovedAt` timestamp,
	`fundingSource` varchar(100),
	`maxParticipants` int,
	`currentParticipants` int DEFAULT 0,
	`waitlistEnabled` boolean DEFAULT false,
	`organizedBy` int,
	`approvedBy` int,
	`coordinatorId` int,
	`nefSubmittedAt` timestamp,
	`nefSubmittedBy` int,
	`nefApprovedAt` timestamp,
	`nefDecision` varchar(50),
	`nefDecisionNotes` text,
	`nefDecisionAt` timestamp,
	`nrfSubmittedAt` timestamp,
	`nrfSubmittedBy` int,
	`nrfApprovedAt` timestamp,
	`certificateIssued` boolean DEFAULT false,
	`certificateIssuedAt` timestamp,
	`impactScore` decimal(5,2),
	`performanceScore` decimal(5,2),
	`governanceVersion` varchar(50),
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `activities_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `activity_approvals` (
	`id` int AUTO_INCREMENT NOT NULL,
	`activityId` int NOT NULL,
	`stepNumber` int NOT NULL,
	`approverRole` varchar(100),
	`approverUserId` int,
	`decision` varchar(50),
	`decidedAt` timestamp,
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `activity_approvals_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `activity_participants` (
	`id` int AUTO_INCREMENT NOT NULL,
	`activityId` int NOT NULL,
	`userId` int NOT NULL,
	`role` varchar(50) DEFAULT 'participant',
	`status` enum('registered','confirmed','attended','no_show','cancelled') DEFAULT 'registered',
	`checkedIn` boolean DEFAULT false,
	`checkedInAt` timestamp,
	`certificateIssued` boolean DEFAULT false,
	`evaluationSubmitted` boolean DEFAULT false,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `activity_participants_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `activity_reports` (
	`id` int AUTO_INCREMENT NOT NULL,
	`activityId` int NOT NULL,
	`reportType` varchar(50) NOT NULL,
	`content` json,
	`submittedBy` int,
	`submittedAt` timestamp,
	`status` enum('draft','submitted','approved') DEFAULT 'draft',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `activity_reports_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `announcements` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`title` varchar(255) NOT NULL,
	`content` text NOT NULL,
	`type` enum('info','urgent','event','policy','general') DEFAULT 'general',
	`priority` enum('critical','high','medium','low') DEFAULT 'medium',
	`targetAudience` json,
	`publishAt` timestamp,
	`expiresAt` timestamp,
	`status` enum('draft','scheduled','published','archived') DEFAULT 'draft',
	`readBy` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `announcements_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `budget_line_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`budgetId` int NOT NULL,
	`category` varchar(100) NOT NULL,
	`description` varchar(255),
	`allocated` decimal(15,2) NOT NULL,
	`spent` decimal(15,2) DEFAULT '0',
	`accountId` int,
	`metadata` json,
	CONSTRAINT `budget_line_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `bylaw_change_proposals` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`proposedChanges` text NOT NULL,
	`submittedById` int NOT NULL,
	`submittedByType` varchar(50) NOT NULL,
	`supportingChapterIds` json,
	`status` enum('draft','submitted','under_review','nga_pending','adopted','rejected') NOT NULL DEFAULT 'draft',
	`targetNgaDate` timestamp,
	`voteResult` varchar(50),
	`adoptedAt` timestamp,
	`effectiveFrom` timestamp,
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `bylaw_change_proposals_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `chapter_leadership` (
	`id` int AUTO_INCREMENT NOT NULL,
	`chapterId` int NOT NULL,
	`userId` int NOT NULL,
	`position` varchar(100) NOT NULL,
	`termStart` timestamp,
	`termEnd` timestamp,
	`status` enum('active','former','interim') DEFAULT 'active',
	`electedAt` timestamp,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `chapter_leadership_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `chapters` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`name` varchar(255) NOT NULL,
	`shortName` varchar(50),
	`institutionId` int,
	`city` varchar(100),
	`province` varchar(100),
	`type` enum('permanent','temporary','candidate','coordinator_institute') DEFAULT 'candidate',
	`status` enum('active','suspended','terminated','pending_renewal') DEFAULT 'active',
	`recognitionDate` timestamp,
	`renewalDate` timestamp,
	`memberCount` int DEFAULT 0,
	`financialStatus` varchar(50),
	`outstandingDebt` decimal(10,2) DEFAULT '0',
	`complianceScore` decimal(5,2),
	`lastReportDate` timestamp,
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `chapters_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `document_versions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`documentId` int NOT NULL,
	`versionNumber` int NOT NULL,
	`content` text,
	`fileUrl` varchar(500),
	`changeDescription` text,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `document_versions_id` PRIMARY KEY(`id`),
	CONSTRAINT `dv_unique_version` UNIQUE(`documentId`,`versionNumber`)
);
--> statement-breakpoint
CREATE TABLE `org_documents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`title` varchar(255) NOT NULL,
	`description` text,
	`type` varchar(50) NOT NULL,
	`category` varchar(100),
	`status` enum('draft','under_review','approved','published','superseded','archived') NOT NULL DEFAULT 'draft',
	`visibility` enum('public','members_only','leadership_only','private') DEFAULT 'members_only',
	`content` text,
	`fileUrl` varchar(500),
	`fileSize` int,
	`mimeType` varchar(100),
	`version` int NOT NULL DEFAULT 1,
	`versionLabel` varchar(50),
	`supersedesDocumentId` int,
	`parentFolderId` int,
	`effectiveFrom` timestamp,
	`effectiveUntil` timestamp,
	`retentionDays` int,
	`tags` json,
	`permissions` json,
	`createdBy` int,
	`approvedBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `org_documents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `event_delegates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`eventId` int NOT NULL,
	`userId` int NOT NULL,
	`chapterId` int,
	`role` varchar(50) DEFAULT 'delegate',
	`credentialFormSubmitted` boolean DEFAULT false,
	`votingEligible` boolean DEFAULT false,
	`lcType` varchar(50),
	`checkedIn` boolean DEFAULT false,
	`checkedInAt` timestamp,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `event_delegates_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `event_registrations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`eventId` int NOT NULL,
	`userId` int NOT NULL,
	`status` enum('pending','confirmed','cancelled','waitlisted') DEFAULT 'pending',
	`checkedIn` boolean DEFAULT false,
	`checkedInAt` timestamp,
	`paymentStatus` varchar(50),
	`certificateIssued` boolean DEFAULT false,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `event_registrations_id` PRIMARY KEY(`id`),
	CONSTRAINT `er_unique` UNIQUE(`eventId`,`userId`)
);
--> statement-breakpoint
CREATE TABLE `event_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`eventId` int NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`startTime` timestamp NOT NULL,
	`endTime` timestamp NOT NULL,
	`room` varchar(100),
	`speakerName` varchar(255),
	`speakerUserId` int,
	`maxCapacity` int,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `event_sessions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`title` varchar(255) NOT NULL,
	`description` text,
	`type` enum('conference','nga','sga','oga','presidents_session','assembly','meeting','workshop','webinar','training','social','campaign','custom') DEFAULT 'conference',
	`status` enum('draft','published','registration_open','registration_closed','in_progress','completed','cancelled') DEFAULT 'draft',
	`startDate` timestamp NOT NULL,
	`endDate` timestamp NOT NULL,
	`registrationDeadline` timestamp,
	`venue` varchar(500),
	`city` varchar(100),
	`onlineUrl` varchar(500),
	`mode` enum('in_person','online','hybrid') DEFAULT 'in_person',
	`modeChangeApproved` boolean DEFAULT false,
	`maxCapacity` int,
	`currentRegistrations` int DEFAULT 0,
	`fee` int DEFAULT 0,
	`certificateTemplateId` int,
	`bannerUrl` varchar(500),
	`quorumRequired` int,
	`quorumMet` boolean DEFAULT false,
	`isNga` boolean DEFAULT false,
	`ngaoCId` int,
	`scheduledBeforeAug20` boolean DEFAULT false,
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `expense_claims` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`organizationId` int,
	`title` varchar(255) NOT NULL,
	`description` text,
	`totalAmount` decimal(15,2) NOT NULL,
	`currency` varchar(3) DEFAULT 'PKR',
	`status` enum('draft','submitted','under_review','approved','rejected','paid') DEFAULT 'draft',
	`receiptUrls` json,
	`category` varchar(100),
	`relatedActivityId` int,
	`relatedEventId` int,
	`reviewedBy` int,
	`reviewedAt` timestamp,
	`reviewNotes` text,
	`paidAt` timestamp,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `expense_claims_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `finance_accounts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`name` varchar(255) NOT NULL,
	`type` enum('income','expense','asset','liability','equity') NOT NULL,
	`code` varchar(50),
	`description` text,
	`balance` decimal(15,2) DEFAULT '0',
	`currency` varchar(3) DEFAULT 'PKR',
	`status` enum('active','inactive','archived') DEFAULT 'active',
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `finance_accounts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `finance_budgets` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`name` varchar(255) NOT NULL,
	`fiscalYear` varchar(20) NOT NULL,
	`totalBudget` decimal(15,2) NOT NULL,
	`spent` decimal(15,2) DEFAULT '0',
	`status` enum('draft','proposed','approved','active','closed') DEFAULT 'draft',
	`approvedBy` int,
	`approvedAt` timestamp,
	`supcoReviewed` boolean DEFAULT false,
	`supcoReviewAt` timestamp,
	`ngaApproved` boolean DEFAULT false,
	`ngaApprovedAt` timestamp,
	`financialYearStart` timestamp,
	`financialYearEnd` timestamp,
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `finance_budgets_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `finance_transactions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`type` enum('income','expense','transfer','reimbursement') NOT NULL,
	`amount` decimal(15,2) NOT NULL,
	`currency` varchar(3) DEFAULT 'PKR',
	`description` text,
	`category` varchar(100),
	`accountId` int,
	`budgetId` int,
	`relatedEntityType` varchar(50),
	`relatedEntityId` int,
	`status` enum('draft','pending_vpf','pending_president','pending_eb','approved','paid','rejected','reconciled') DEFAULT 'draft',
	`receiptUrl` varchar(500),
	`approvalTier` varchar(50),
	`approvedBy` int,
	`approvedAt` timestamp,
	`secondSignatoryId` int,
	`secondSignedAt` timestamp,
	`paidAt` timestamp,
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `finance_transactions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `funding_cycles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`name` varchar(255) NOT NULL,
	`fund_type` enum('nef','nrf') NOT NULL,
	`description` text,
	`status` enum('draft','open','submission_closed','under_review','decided','closed') NOT NULL DEFAULT 'draft',
	`submissionStart` timestamp NOT NULL,
	`submissionEnd` timestamp NOT NULL,
	`reviewStart` timestamp,
	`reviewEnd` timestamp,
	`totalBudget` decimal(15,2),
	`maxPerGrant` decimal(15,2),
	`categories` json,
	`eligibilityCriteria` json,
	`scoringRubric` json,
	`requiredDocuments` json,
	`metadata` json,
	`createdById` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `funding_cycles_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `funding_proposals` (
	`id` int AUTO_INCREMENT NOT NULL,
	`cycleId` int NOT NULL,
	`submittedById` int NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text NOT NULL,
	`category` varchar(100),
	`requestedAmount` decimal(15,2) NOT NULL,
	`approvedAmount` decimal(15,2),
	`status` enum('draft','submitted','under_review','scored','shortlisted','approved','rejected','funded','in_progress','reporting','completed','closed') NOT NULL DEFAULT 'draft',
	`objectives` text,
	`methodology` text,
	`expectedOutcomes` text,
	`timeline` text,
	`budget` json,
	`attachments` json,
	`scores` json,
	`totalScore` decimal(5,2),
	`chapterId` int,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `funding_proposals_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `grant_disbursements` (
	`id` int AUTO_INCREMENT NOT NULL,
	`proposalId` int NOT NULL,
	`milestone` varchar(255) NOT NULL,
	`amount` decimal(15,2) NOT NULL,
	`status` enum('pending','disbursed','held','returned') DEFAULT 'pending',
	`dueDate` timestamp,
	`disbursedAt` timestamp,
	`evidence` json,
	`notes` text,
	`reviewedById` int,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `grant_disbursements_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `nga_oc` (
	`id` int AUTO_INCREMENT NOT NULL,
	`eventId` int NOT NULL,
	`userId` int NOT NULL,
	`role` varchar(100),
	`status` enum('active','former') DEFAULT 'active',
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `nga_oc_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `notification_log` (
	`id` int AUTO_INCREMENT NOT NULL,
	`templateId` int,
	`recipientId` int,
	`channel` enum('email','sms','push','in_app') NOT NULL,
	`subject` varchar(500),
	`body` text,
	`status` enum('queued','sent','delivered','failed','bounced') DEFAULT 'queued',
	`sentAt` timestamp,
	`deliveredAt` timestamp,
	`error` text,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `notification_log_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `communication_templates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`channel` enum('email','sms','push','in_app') NOT NULL,
	`subject` varchar(500),
	`body` text NOT NULL,
	`variables` json,
	`status` enum('active','inactive') DEFAULT 'active',
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `communication_templates_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `projects` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`title` varchar(255) NOT NULL,
	`description` text,
	`status` enum('draft','planning','active','on_hold','completed','cancelled') DEFAULT 'draft',
	`priority` enum('critical','high','medium','low') DEFAULT 'medium',
	`startDate` timestamp,
	`endDate` timestamp,
	`budget` decimal(15,2),
	`progress` int DEFAULT 0,
	`ownerId` int,
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `projects_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `publication_approvals` (
	`id` int AUTO_INCREMENT NOT NULL,
	`documentId` int,
	`announcementId` int,
	`title` varchar(255) NOT NULL,
	`type` varchar(50) NOT NULL,
	`submittedById` int NOT NULL,
	`status` enum('submitted','under_review','approved','rejected') NOT NULL DEFAULT 'submitted',
	`reviewedById` int,
	`reviewNotes` text,
	`reviewedAt` timestamp,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `publication_approvals_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `search_index` (
	`id` int AUTO_INCREMENT NOT NULL,
	`entityType` varchar(50) NOT NULL,
	`entityId` int NOT NULL,
	`title` varchar(255) NOT NULL,
	`subtitle` varchar(255),
	`content` text,
	`tags` json,
	`organizationId` int,
	`visibility` varchar(50) DEFAULT 'members_only',
	`metadata` json,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `search_index_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sc_members` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`standingCommittee` varchar(50) NOT NULL,
	`role` varchar(50) DEFAULT 'member',
	`termStart` timestamp,
	`termEnd` timestamp,
	`status` enum('active','former') DEFAULT 'active',
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `sc_members_id` PRIMARY KEY(`id`),
	CONSTRAINT `scm_unique` UNIQUE(`userId`,`standingCommittee`)
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`projectId` int,
	`title` varchar(255) NOT NULL,
	`description` text,
	`status` enum('todo','in_progress','review','done','cancelled') DEFAULT 'todo',
	`priority` enum('critical','high','medium','low') DEFAULT 'medium',
	`assignedTo` int,
	`dueDate` timestamp,
	`completedAt` timestamp,
	`estimatedHours` int,
	`actualHours` int,
	`tags` json,
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `tasks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `ccc_members` (
	`id` int AUTO_INCREMENT NOT NULL,
	`meetingId` int NOT NULL,
	`userId` int NOT NULL,
	`role` enum('chair','member','observer') DEFAULT 'member',
	`appointedAt` timestamp NOT NULL DEFAULT (now()),
	`appointedBy` varchar(255),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `ccc_members_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `ccc_reviews` (
	`id` int AUTO_INCREMENT NOT NULL,
	`meetingId` int NOT NULL,
	`delegationId` int NOT NULL,
	`status` enum('pending','under_review','approved','rejected','conditional','overridden') NOT NULL DEFAULT 'pending',
	`membershipValid` boolean,
	`financialClear` boolean,
	`documentsComplete` boolean,
	`eligibilityVerified` boolean,
	`reviewerNotes` text,
	`rejectionReason` text,
	`reviewedAt` timestamp,
	`reviewedBy` int,
	`preliminaryReport` text,
	`finalReport` text,
	`reportAdopted` boolean DEFAULT false,
	`reportAdoptedAt` timestamp,
	`overridden` boolean DEFAULT false,
	`overrideMotionId` int,
	`overrideAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `ccc_reviews_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `financial_committee` (
	`id` int AUTO_INCREMENT NOT NULL,
	`meetingId` int NOT NULL,
	`userId` int NOT NULL,
	`role` enum('chair','member') DEFAULT 'member',
	`appointedAt` timestamp NOT NULL DEFAULT (now()),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `financial_committee_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `nga_agenda` (
	`id` int AUTO_INCREMENT NOT NULL,
	`meetingId` int NOT NULL,
	`order` int NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`type` enum('opening','plenary','standing_committee','workshop','election','bylaw_changes','reports','closing','other') NOT NULL,
	`isLocked` boolean DEFAULT false,
	`lockedBy` int,
	`lockedAt` timestamp,
	`scheduledStart` timestamp,
	`scheduledEnd` timestamp,
	`timeAllotted` int,
	`status` enum('proposed','approved','in_progress','completed','skipped') DEFAULT 'proposed',
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `nga_agenda_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `nga_decisions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`meetingId` int NOT NULL,
	`decisionId` varchar(100) NOT NULL,
	`type` varchar(50) NOT NULL,
	`title` varchar(500) NOT NULL,
	`description` text,
	`motionId` int,
	`agendaItemId` int,
	`voteResult` json,
	`decidedAt` timestamp NOT NULL,
	`effectiveAt` timestamp,
	`documents` json,
	`auditHash` varchar(256),
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `nga_decisions_id` PRIMARY KEY(`id`),
	CONSTRAINT `nga_decisions_decisionId_unique` UNIQUE(`decisionId`)
);
--> statement-breakpoint
CREATE TABLE `nga_delegates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`delegationId` int NOT NULL,
	`meetingId` int NOT NULL,
	`userId` int NOT NULL,
	`role` enum('head','delegate','observer','staff','faculty') NOT NULL DEFAULT 'delegate',
	`isVoter` boolean DEFAULT false,
	`votingCardIssued` boolean DEFAULT false,
	`votingCardReturned` boolean DEFAULT false,
	`registeredAt` timestamp NOT NULL DEFAULT (now()),
	`checkedIn` boolean DEFAULT false,
	`checkedInAt` timestamp,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `nga_delegates_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `nga_delegations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`meetingId` int NOT NULL,
	`organizationId` int NOT NULL,
	`organizationType` varchar(50) NOT NULL,
	`organizationName` varchar(255) NOT NULL,
	`headOfDelegationId` int,
	`delegateCount` int DEFAULT 0,
	`maxDelegates` int DEFAULT 10,
	`plenaryVotes` int DEFAULT 0,
	`electionVotes` int DEFAULT 0,
	`status` enum('registered','credentialed','active','suspended','withdrawn') NOT NULL DEFAULT 'registered',
	`hasOutstandingDebt` boolean DEFAULT false,
	`debtAmount` int DEFAULT 0,
	`feePaid` boolean DEFAULT false,
	`credentialFormSubmitted` boolean DEFAULT false,
	`credentialFormSubmittedAt` timestamp,
	`credentialStatus` enum('pending','submitted','approved','rejected','overridden') DEFAULT 'pending',
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `nga_delegations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `nga_meetings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`title` varchar(255) NOT NULL,
	`description` text,
	`edition` varchar(50),
	`status` enum('planning','organizing_committee','call_for_participation','registration','credentialing','preparation','opening','plenary','committees','elections','reports','bylaw_changes','closing','certification','archive') NOT NULL DEFAULT 'planning',
	`mode` enum('in_person','online','hybrid') NOT NULL DEFAULT 'in_person',
	`scheduledStart` timestamp NOT NULL,
	`scheduledEnd` timestamp NOT NULL,
	`actualStart` timestamp,
	`actualEnd` timestamp,
	`venue` varchar(500),
	`city` varchar(100),
	`onlineUrl` varchar(500),
	`quorumRequired` int,
	`quorumMet` boolean DEFAULT false,
	`organizingCommitteeId` int,
	`plenaryTeamId` int,
	`governanceVersion` varchar(50),
	`participationFee` int,
	`budgetApproved` boolean DEFAULT false,
	`createdById` int,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `nga_meetings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `nga_minutes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`meetingId` int NOT NULL,
	`version` int NOT NULL DEFAULT 1,
	`status` enum('draft','reviewed','adopted','published') NOT NULL DEFAULT 'draft',
	`content` text NOT NULL,
	`summary` text,
	`attendees` json,
	`quorumRecord` json,
	`decisions` json,
	`approvedAt` timestamp,
	`approvedBy` int,
	`recordedBy` int,
	`recordedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `nga_minutes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `nga_roll_call` (
	`id` int AUTO_INCREMENT NOT NULL,
	`meetingId` int NOT NULL,
	`plenarySessionId` int,
	`delegationId` int NOT NULL,
	`organizationName` varchar(255) NOT NULL,
	`present` boolean DEFAULT false,
	`arrivedAt` timestamp,
	`departedAt` timestamp,
	`votingCardIssued` boolean DEFAULT false,
	`votingCardIssuedAt` timestamp,
	`votingCardReturned` boolean DEFAULT false,
	`votingCardReturnedAt` timestamp,
	`plenaryVotes` int DEFAULT 0,
	`electionVotes` int DEFAULT 0,
	`calledAt` timestamp,
	`responded` boolean DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `nga_roll_call_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sga_meetings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`title` varchar(255) NOT NULL,
	`description` text,
	`reason` text,
	`status` enum('proposed','approved','scheduled','in_progress','completed','cancelled') NOT NULL DEFAULT 'proposed',
	`proposedBy` varchar(255),
	`ebtoApproved` boolean DEFAULT false,
	`ebtoApprovedAt` timestamp,
	`supcoApproved` boolean DEFAULT false,
	`supcoApprovedAt` timestamp,
	`lcVotingApproved` boolean DEFAULT false,
	`lcVotingApprovedAt` timestamp,
	`mode` enum('in_person','online') NOT NULL DEFAULT 'in_person',
	`scheduledStart` timestamp NOT NULL,
	`scheduledEnd` timestamp NOT NULL,
	`actualStart` timestamp,
	`actualEnd` timestamp,
	`noticeSentAt` timestamp,
	`quorumRequired` int,
	`quorumMet` boolean DEFAULT false,
	`governanceVersion` varchar(50),
	`createdById` int,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `sga_meetings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `voting_rights_calculations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`meetingId` int NOT NULL,
	`meetingType` varchar(50) NOT NULL,
	`delegationId` int NOT NULL,
	`organizationType` varchar(50) NOT NULL,
	`plenaryVotes` int DEFAULT 0,
	`electionVotes` int DEFAULT 0,
	`ruleKey` varchar(200),
	`ruleVersion` varchar(50),
	`eligible` boolean DEFAULT true,
	`eligibilityReason` text,
	`financialClear` boolean DEFAULT true,
	`debtAmount` int DEFAULT 0,
	`debtThreshold` int DEFAULT 2000,
	`credentialApproved` boolean DEFAULT false,
	`calculation` text,
	`calculatedAt` timestamp NOT NULL DEFAULT (now()),
	`governanceVersion` varchar(50),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `voting_rights_calculations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `in_app_notifications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`title` varchar(255) NOT NULL,
	`message` text NOT NULL,
	`type` enum('info','success','warning','error') DEFAULT 'info',
	`linkUrl` varchar(500),
	`linkText` varchar(100),
	`entityType` varchar(50),
	`entityId` int,
	`read` boolean DEFAULT false,
	`readAt` timestamp,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `in_app_notifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `notification_preferences` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`emailEnabled` boolean DEFAULT true,
	`pushEnabled` boolean DEFAULT true,
	`inAppEnabled` boolean DEFAULT true,
	`smsEnabled` boolean DEFAULT false,
	`preferences` json,
	`quietHoursStart` varchar(5),
	`quietHoursEnd` varchar(5),
	`quietHoursTimezone` varchar(50),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `notification_preferences_id` PRIMARY KEY(`id`),
	CONSTRAINT `notification_preferences_userId_unique` UNIQUE(`userId`)
);
--> statement-breakpoint
CREATE TABLE `notification_queue` (
	`id` int AUTO_INCREMENT NOT NULL,
	`templateKey` varchar(100) NOT NULL,
	`recipientId` int,
	`recipientEmail` varchar(320),
	`recipientPhone` varchar(20),
	`subject` varchar(500),
	`bodyHtml` text,
	`bodyText` text,
	`data` json,
	`type` enum('email','push','in_app','sms') NOT NULL,
	`status` enum('pending','processing','sent','delivered','read','failed','cancelled') NOT NULL DEFAULT 'pending',
	`retryCount` int DEFAULT 0,
	`maxRetries` int DEFAULT 3,
	`lastAttemptAt` timestamp,
	`scheduledFor` timestamp,
	`sentAt` timestamp,
	`deliveredAt` timestamp,
	`readAt` timestamp,
	`priority` enum('low','normal','high','urgent') DEFAULT 'normal',
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `notification_queue_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `notification_templates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`key` varchar(100) NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`type` enum('email','push','in_app','sms') NOT NULL,
	`subject` varchar(500),
	`bodyHtml` text,
	`bodyText` text,
	`placeholders` json,
	`enabled` boolean DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `notification_templates_id` PRIMARY KEY(`id`),
	CONSTRAINT `notification_templates_key_unique` UNIQUE(`key`)
);
--> statement-breakpoint
CREATE TABLE `application_definitions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`name` varchar(255) NOT NULL,
	`description` text,
	`type` varchar(50) NOT NULL,
	`formSchema` json,
	`workflowId` int,
	`status` enum('draft','active','inactive','archived') DEFAULT 'draft',
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `application_definitions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `application_submissions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`definitionId` int NOT NULL,
	`applicantId` int NOT NULL,
	`status` enum('submitted','under_review','approved','rejected','withdrawn','expired') DEFAULT 'submitted',
	`formData` json,
	`reviewNotes` text,
	`reviewedBy` int,
	`reviewedAt` timestamp,
	`decisionAt` timestamp,
	`organizationId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `application_submissions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `award_nominations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`awardId` int NOT NULL,
	`nomineeId` int NOT NULL,
	`nominatorId` int NOT NULL,
	`justification` text NOT NULL,
	`status` enum('submitted','under_review','shortlisted','awarded','rejected') DEFAULT 'submitted',
	`decisionNotes` text,
	`decidedBy` int,
	`decidedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `award_nominations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `awards` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`title` varchar(255) NOT NULL,
	`description` text,
	`category` enum('excellence','service','leadership','innovation','humanitarian','academic','other') DEFAULT 'excellence',
	`criteria` text,
	`frequency` varchar(50),
	`nominationOpen` boolean DEFAULT false,
	`nominationDeadline` timestamp,
	`status` enum('active','inactive','archived') DEFAULT 'active',
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `awards_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `committee_memberships` (
	`id` int AUTO_INCREMENT NOT NULL,
	`committeeId` int NOT NULL,
	`userId` int NOT NULL,
	`role` varchar(100),
	`status` enum('active','inactive','resigned','removed') DEFAULT 'active',
	`startDate` timestamp,
	`endDate` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `committee_memberships_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `export_jobs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`type` varchar(50) NOT NULL,
	`format` enum('csv','xlsx','json','pdf') NOT NULL,
	`status` enum('pending','processing','completed','failed') DEFAULT 'pending',
	`filters` json,
	`fileUrl` varchar(500),
	`fileSize` int,
	`recordCount` int DEFAULT 0,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`completedAt` timestamp,
	CONSTRAINT `export_jobs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `import_jobs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`type` varchar(50) NOT NULL,
	`format` enum('csv','xlsx','json','xml') NOT NULL,
	`status` enum('pending','processing','completed','failed','cancelled') DEFAULT 'pending',
	`fileName` varchar(255),
	`totalRows` int DEFAULT 0,
	`processedRows` int DEFAULT 0,
	`successRows` int DEFAULT 0,
	`errorRows` int DEFAULT 0,
	`errors` json,
	`mapping` json,
	`result` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`completedAt` timestamp,
	CONSTRAINT `import_jobs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `meetings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`title` varchar(255) NOT NULL,
	`type` enum('board','committee','task_force','general','special','working_group') DEFAULT 'board',
	`status` enum('scheduled','in_progress','completed','cancelled','postponed') DEFAULT 'scheduled',
	`scheduledDate` timestamp,
	`endDate` timestamp,
	`venue` varchar(255),
	`onlineUrl` varchar(500),
	`mode` enum('in_person','online','hybrid') DEFAULT 'in_person',
	`quorum` int,
	`agenda` json,
	`minutes` text,
	`decisions` json,
	`attendees` json,
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `meetings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `member_skills` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`skillName` varchar(100) NOT NULL,
	`category` varchar(50),
	`proficiency` enum('beginner','intermediate','advanced','expert') DEFAULT 'intermediate',
	`verified` boolean DEFAULT false,
	`verifiedBy` int,
	`endorsements` int DEFAULT 0,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `member_skills_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `training_courses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`title` varchar(255) NOT NULL,
	`description` text,
	`category` varchar(100),
	`type` enum('self_paced','instructor_led','hybrid','workshop') DEFAULT 'self_paced',
	`duration` int,
	`maxEnrollments` int,
	`currentEnrollments` int DEFAULT 0,
	`passingScore` int DEFAULT 70,
	`certificateTemplate` varchar(255),
	`status` enum('draft','published','archived') DEFAULT 'draft',
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `training_courses_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `training_enrollments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`courseId` int NOT NULL,
	`userId` int NOT NULL,
	`status` enum('enrolled','in_progress','completed','dropped') DEFAULT 'enrolled',
	`progress` int DEFAULT 0,
	`score` int,
	`passed` boolean,
	`certificateIssued` boolean DEFAULT false,
	`enrolledAt` timestamp NOT NULL DEFAULT (now()),
	`completedAt` timestamp,
	CONSTRAINT `training_enrollments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `volunteer_opportunities` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`title` varchar(255) NOT NULL,
	`description` text,
	`type` varchar(50) NOT NULL,
	`skills` json,
	`commitmentHours` int,
	`startDate` timestamp,
	`endDate` timestamp,
	`maxVolunteers` int,
	`currentVolunteers` int DEFAULT 0,
	`status` enum('open','filled','closed','cancelled') DEFAULT 'open',
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `volunteer_opportunities_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `volunteer_signups` (
	`id` int AUTO_INCREMENT NOT NULL,
	`opportunityId` int NOT NULL,
	`userId` int NOT NULL,
	`status` enum('pending','approved','rejected','completed','cancelled') DEFAULT 'pending',
	`hoursLogged` decimal(6,2) DEFAULT '0',
	`supervisorId` int,
	`feedback` text,
	`rating` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `volunteer_signups_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `membership_terminations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`organizationId` int,
	`type` enum('voluntary_resignation','conduct_based','non_payment','inactivity','disciplinary') NOT NULL,
	`status` enum('initiated','show_cause_issued','show_cause_response_pending','show_cause_response_received','judging_panel_assigned','judging_panel_hearing','judging_panel_decision','appeal_pending','appeal_hearing','appeal_decision','finalized','reversed') NOT NULL DEFAULT 'initiated',
	`initiatedAt` timestamp NOT NULL DEFAULT (now()),
	`initiatedBy` int,
	`initiationReason` text NOT NULL,
	`initiationEvidence` json,
	`showCauseIssuedAt` timestamp,
	`showCauseDeadline` timestamp,
	`showCauseResponse` text,
	`showCauseResponseAt` timestamp,
	`judgingPanelMemberIds` json,
	`judgingPanelDecisionAt` timestamp,
	`judgingPanelDecision` enum('terminate','warn','suspend','dismiss'),
	`judgingPanelReason` text,
	`appealEligible` boolean DEFAULT true,
	`appealDeadline` timestamp,
	`appealFiledAt` timestamp,
	`appealGrounds` text,
	`appealPanelMemberIds` json,
	`appealDecisionAt` timestamp,
	`appealDecision` enum('upheld','reversed','modified'),
	`appealReason` text,
	`finalizedAt` timestamp,
	`effectiveDate` timestamp,
	`reversedAt` timestamp,
	`reversedBy` int,
	`reversalReason` text,
	`memberNotifiedAt` timestamp,
	`organizationNotifiedAt` timestamp,
	`auditHash` varchar(256),
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `membership_terminations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `oath_definitions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`title` varchar(255) NOT NULL,
	`content` text NOT NULL,
	`language` varchar(50) DEFAULT 'en',
	`applicableTo` enum('president','board','officials','delegates','observers','staff','custom') NOT NULL,
	`version` varchar(50) NOT NULL,
	`effectiveFrom` timestamp NOT NULL,
	`effectiveUntil` timestamp,
	`status` enum('draft','active','superseded','archived') NOT NULL DEFAULT 'draft',
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `oath_definitions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `oath_records` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`oathDefinitionId` int NOT NULL,
	`meetingId` int,
	`meetingType` varchar(50),
	`administeredAt` timestamp NOT NULL,
	`administeredBy` int,
	`witnesses` json,
	`method` enum('verbal','written','electronic','digital_signature') NOT NULL,
	`writtenCopyPath` varchar(500),
	`signatureData` text,
	`digitalSignatureHash` varchar(256),
	`status` enum('pending','administered','verified','revoked','expired') NOT NULL DEFAULT 'pending',
	`validFrom` timestamp NOT NULL,
	`validUntil` timestamp,
	`revokedAt` timestamp,
	`revokedReason` text,
	`revokedBy` int,
	`auditHash` varchar(256),
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `oath_records_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `proxy_voting_authorizations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`meetingId` int NOT NULL,
	`granterId` int NOT NULL,
	`granterName` varchar(255) NOT NULL,
	`granterDelegationId` int,
	`recipientId` int NOT NULL,
	`recipientName` varchar(255) NOT NULL,
	`recipientDelegationId` int,
	`scope` enum('bylaw_changes_only','full','election_only') NOT NULL DEFAULT 'bylaw_changes_only',
	`proxyNumber` int NOT NULL,
	`status` enum('active','revoked','expired','used') NOT NULL DEFAULT 'active',
	`validFrom` timestamp NOT NULL,
	`validUntil` timestamp NOT NULL,
	`writtenAuthorization` text,
	`authorizationHash` varchar(256),
	`usedAt` timestamp,
	`usedForMotionId` int,
	`revokedAt` timestamp,
	`revokedReason` text,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `proxy_voting_authorizations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `disciplinary_cases` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`caseNumber` varchar(50) NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`type` enum('complaint','incident','violation','misconduct','conflict_of_interest') NOT NULL,
	`severity` enum('low','medium','high','critical') DEFAULT 'medium',
	`status` enum('open','under_investigation','hearing_scheduled','hearing_completed','decision_pending','resolved','appealed','closed') DEFAULT 'open',
	`complainantId` int,
	`complainantName` varchar(255),
	`complainantEmail` varchar(320),
	`respondentId` int,
	`respondentName` varchar(255),
	`investigatorId` int,
	`investigationNotes` text,
	`investigationStartedAt` timestamp,
	`investigationCompletedAt` timestamp,
	`hearingDate` timestamp,
	`hearingPanel` json,
	`hearingNotes` text,
	`decision` varchar(255),
	`decisionNotes` text,
	`sanctions` json,
	`decidedBy` int,
	`decidedAt` timestamp,
	`appealDeadline` timestamp,
	`appealStatus` varchar(50),
	`evidence` json,
	`confidentialityLevel` varchar(50) DEFAULT 'confidential',
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `disciplinary_cases_id` PRIMARY KEY(`id`),
	CONSTRAINT `disciplinary_cases_caseNumber_unique` UNIQUE(`caseNumber`)
);
--> statement-breakpoint
CREATE TABLE `feedback_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`type` enum('feedback','complaint','suggestion','service_request','compliment') NOT NULL,
	`category` varchar(100),
	`subject` varchar(255) NOT NULL,
	`description` text NOT NULL,
	`status` enum('submitted','acknowledged','in_progress','resolved','closed','escalated') DEFAULT 'submitted',
	`priority` enum('low','medium','high','urgent') DEFAULT 'medium',
	`submitterId` int,
	`isAnonymous` boolean DEFAULT false,
	`assignedTo` int,
	`assignedAt` timestamp,
	`response` text,
	`respondedBy` int,
	`respondedAt` timestamp,
	`satisfactionRating` int,
	`satisfactionComment` text,
	`escalatedTo` int,
	`escalationReason` text,
	`attachments` json,
	`tags` json,
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `feedback_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `impersonation_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`administratorId` int NOT NULL,
	`targetUserId` int NOT NULL,
	`reason` text NOT NULL,
	`status` enum('active','ended') DEFAULT 'active',
	`startedAt` timestamp NOT NULL DEFAULT (now()),
	`endedAt` timestamp,
	`ipAddress` varchar(45),
	`userAgent` varchar(500),
	`actionsPerformed` json,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `impersonation_sessions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `inventory_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`name` varchar(255) NOT NULL,
	`description` text,
	`category` varchar(100),
	`type` enum('equipment','badge','device','event_asset','furniture','vehicle','other') DEFAULT 'equipment',
	`status` enum('available','in_use','maintenance','lost','disposed','reserved') DEFAULT 'available',
	`condition` enum('new','good','fair','poor','damaged') DEFAULT 'new',
	`serialNumber` varchar(100),
	`assetTag` varchar(50),
	`barcode` varchar(100),
	`purchasePrice` decimal(10,2),
	`currentValue` decimal(10,2),
	`purchaseDate` timestamp,
	`warrantyExpiry` timestamp,
	`location` varchar(255),
	`building` varchar(100),
	`room` varchar(50),
	`assignedTo` int,
	`assignedToName` varchar(255),
	`assignedAt` timestamp,
	`expectedReturnDate` timestamp,
	`lastMaintenanceDate` timestamp,
	`nextMaintenanceDate` timestamp,
	`maintenanceNotes` text,
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `inventory_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `inventory_transactions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`itemId` int NOT NULL,
	`type` varchar(50) NOT NULL,
	`fromUserId` int,
	`toUserId` int,
	`fromLocation` varchar(255),
	`toLocation` varchar(255),
	`notes` text,
	`performedBy` int,
	`performedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `inventory_transactions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `mfa_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`totpEnabled` boolean DEFAULT false,
	`totpSecret` varchar(255),
	`totpVerifiedAt` timestamp,
	`recoveryCodes` json,
	`recoveryCodesUsed` json,
	`backupEmail` varchar(320),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `mfa_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `mfa_settings_userId_unique` UNIQUE(`userId`)
);
--> statement-breakpoint
CREATE TABLE `mfa_verifications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`method` varchar(50) NOT NULL,
	`success` boolean NOT NULL,
	`ipAddress` varchar(45),
	`userAgent` varchar(500),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `mfa_verifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `safeguarding_incidents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`incidentNumber` varchar(50) NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`category` enum('child_protection','vulnerable_adult','abuse','harassment','bullying','discrimination','safeguarding_concern','other') NOT NULL,
	`severity` enum('low','medium','high','critical') DEFAULT 'medium',
	`status` enum('reported','acknowledged','investigating','escalated','resolved','closed') DEFAULT 'reported',
	`reporterId` int,
	`reporterName` varchar(255),
	`reporterRole` varchar(100),
	`isAnonymous` boolean DEFAULT false,
	`affectedPersonId` int,
	`affectedPersonName` varchar(255),
	`designatedOfficerId` int,
	`assignedAt` timestamp,
	`investigationNotes` text,
	`externalReported` boolean DEFAULT false,
	`externalAgency` varchar(255),
	`externalReportDate` timestamp,
	`resolution` text,
	`actionsTaken` json,
	`accessRestrictions` json,
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `safeguarding_incidents_id` PRIMARY KEY(`id`),
	CONSTRAINT `safeguarding_incidents_incidentNumber_unique` UNIQUE(`incidentNumber`)
);
--> statement-breakpoint
CREATE TABLE `ticket_comments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`ticketId` int NOT NULL,
	`userId` int NOT NULL,
	`content` text NOT NULL,
	`isInternal` boolean DEFAULT false,
	`attachments` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `ticket_comments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `tickets` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`ticketNumber` varchar(50) NOT NULL,
	`subject` varchar(255) NOT NULL,
	`description` text,
	`category` varchar(100),
	`priority` enum('low','medium','high','urgent') DEFAULT 'medium',
	`status` enum('open','in_progress','waiting_customer','waiting_internal','resolved','closed') DEFAULT 'open',
	`requesterId` int,
	`assignedTo` int,
	`assignedGroup` varchar(100),
	`slaResponseDeadline` timestamp,
	`slaResolutionDeadline` timestamp,
	`firstResponseAt` timestamp,
	`resolvedAt` timestamp,
	`resolution` text,
	`rootCause` varchar(255),
	`satisfactionRating` int,
	`relatedEntityType` varchar(50),
	`relatedEntityId` int,
	`parentTicketId` int,
	`tags` json,
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `tickets_id` PRIMARY KEY(`id`),
	CONSTRAINT `tickets_ticketNumber_unique` UNIQUE(`ticketNumber`)
);
--> statement-breakpoint
CREATE TABLE `translations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`locale` varchar(10) NOT NULL,
	`namespace` varchar(100) NOT NULL,
	`key` varchar(255) NOT NULL,
	`value` text NOT NULL,
	`context` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `translations_id` PRIMARY KEY(`id`),
	CONSTRAINT `tr_unique` UNIQUE(`locale`,`namespace`,`key`)
);
--> statement-breakpoint
CREATE TABLE `travel_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int,
	`requesterId` int NOT NULL,
	`title` varchar(255) NOT NULL,
	`purpose` text,
	`status` enum('draft','submitted','approved','booking','in_progress','completed','reimbursed','rejected','cancelled') DEFAULT 'draft',
	`destination` varchar(255),
	`departureDate` timestamp,
	`returnDate` timestamp,
	`travelMode` varchar(50),
	`accommodationRequired` boolean DEFAULT false,
	`estimatedCost` decimal(10,2),
	`approvedBudget` decimal(10,2),
	`actualCost` decimal(10,2),
	`advanceAmount` decimal(10,2),
	`approvedBy` int,
	`approvedAt` timestamp,
	`approvalNotes` text,
	`relatedEventType` varchar(50),
	`relatedEventId` int,
	`itinerary` json,
	`documents` json,
	`reimbursementStatus` varchar(50),
	`reimbursementAmount` decimal(10,2),
	`reimbursementDate` timestamp,
	`receiptUrls` json,
	`metadata` json,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `travel_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`invoiceNumber` varchar(50) NOT NULL,
	`amount` decimal(10,2) NOT NULL,
	`currency` varchar(5) DEFAULT 'PKR',
	`status` enum('draft','sent','paid','overdue','cancelled') DEFAULT 'draft',
	`description` varchar(255),
	`periodStart` timestamp,
	`periodEnd` timestamp,
	`paidAt` timestamp,
	`dueDate` timestamp,
	`paymentMethod` varchar(50),
	`paymentReference` varchar(255),
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `invoices_id` PRIMARY KEY(`id`),
	CONSTRAINT `invoices_invoiceNumber_unique` UNIQUE(`invoiceNumber`)
);
--> statement-breakpoint
CREATE TABLE `onboarding_steps` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`step` varchar(50) NOT NULL,
	`status` enum('pending','in_progress','completed','skipped') DEFAULT 'pending',
	`data` json,
	`completedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `onboarding_steps_id` PRIMARY KEY(`id`),
	CONSTRAINT `os_unique_step` UNIQUE(`organizationId`,`step`)
);
--> statement-breakpoint
CREATE TABLE `organization_admins` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`userId` int NOT NULL,
	`role` enum('owner','admin','billing_admin','technical_admin') DEFAULT 'admin',
	`status` enum('active','inactive','pending') DEFAULT 'active',
	`invitedAt` timestamp NOT NULL DEFAULT (now()),
	`acceptedAt` timestamp,
	CONSTRAINT `organization_admins_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `saas_organizations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`slug` varchar(100) NOT NULL,
	`domain` varchar(255),
	`logoUrl` varchar(500),
	`faviconUrl` varchar(500),
	`primaryColor` varchar(20) DEFAULT '#138A73',
	`secondaryColor` varchar(20) DEFAULT '#1B355E',
	`tagline` varchar(255),
	`contactEmail` varchar(320),
	`contactPhone` varchar(20),
	`website` varchar(500),
	`country` varchar(100),
	`timezone` varchar(50) DEFAULT 'Asia/Karachi',
	`planId` int,
	`status` enum('trialing','active','past_due','suspended','cancelled','deactivated') DEFAULT 'trialing',
	`trialEndsAt` timestamp,
	`subscriptionId` varchar(255),
	`settings` json,
	`enabledModules` json DEFAULT ('["members","governance","events","documents"]'),
	`memberCount` int DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `saas_organizations_id` PRIMARY KEY(`id`),
	CONSTRAINT `saas_organizations_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `subscription_plans` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`slug` varchar(50) NOT NULL,
	`description` text,
	`priceMonthly` decimal(10,2) NOT NULL,
	`priceYearly` decimal(10,2),
	`currency` varchar(5) DEFAULT 'PKR',
	`maxMembers` int DEFAULT 100,
	`maxStorage` int DEFAULT 1024,
	`maxApiCalls` int DEFAULT 10000,
	`features` json,
	`modules` json DEFAULT ('["members","governance"]'),
	`isPopular` boolean DEFAULT false,
	`sortOrder` int DEFAULT 0,
	`status` enum('active','inactive','archived') DEFAULT 'active',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `subscription_plans_id` PRIMARY KEY(`id`),
	CONSTRAINT `subscription_plans_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `usage_metrics` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`period` varchar(7) NOT NULL,
	`activeMembers` int DEFAULT 0,
	`totalMembers` int DEFAULT 0,
	`storageUsed` int DEFAULT 0,
	`apiCalls` int DEFAULT 0,
	`documentsCreated` int DEFAULT 0,
	`eventsCreated` int DEFAULT 0,
	`activitiesCreated` int DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `usage_metrics_id` PRIMARY KEY(`id`),
	CONSTRAINT `um_org_period` UNIQUE(`organizationId`,`period`)
);
--> statement-breakpoint
CREATE INDEX `user_idx` ON `audit_log` (`userId`);--> statement-breakpoint
CREATE INDEX `member_idx` ON `cv_entries` (`memberId`);--> statement-breakpoint
CREATE INDEX `member_idx` ON `documents` (`memberId`);--> statement-breakpoint
CREATE INDEX `status_idx` ON `email_queue` (`status`);--> statement-breakpoint
CREATE INDEX `gov_version_idx` ON `governance_versions` (`version`);--> statement-breakpoint
CREATE INDEX `gov_effective_idx` ON `governance_versions` (`effectiveFrom`);--> statement-breakpoint
CREATE INDEX `lc_user_idx` ON `lifecycle_cases` (`userId`);--> statement-breakpoint
CREATE INDEX `lc_status_idx` ON `lifecycle_cases` (`status`);--> statement-breakpoint
CREATE INDEX `mc_user_idx` ON `member_cards` (`userId`);--> statement-breakpoint
CREATE INDEX `member_idx` ON `member_positions` (`memberId`);--> statement-breakpoint
CREATE INDEX `app_email_idx` ON `membership_applications` (`email`);--> statement-breakpoint
CREATE INDEX `app_cnic_idx` ON `membership_applications` (`cnic`);--> statement-breakpoint
CREATE INDEX `app_status_idx` ON `membership_applications` (`status`);--> statement-breakpoint
CREATE INDEX `lc_idx` ON `opportunities` (`localCouncilId`);--> statement-breakpoint
CREATE INDEX `opportunity_idx` ON `opportunity_applications` (`opportunityId`);--> statement-breakpoint
CREATE INDEX `gov_param_version_key_idx` ON `policy_parameters` (`governanceVersionId`,`key`);--> statement-breakpoint
CREATE INDEX `email_idx` ON `users` (`email`);--> statement-breakpoint
CREATE INDEX `cnic_idx` ON `users` (`cnic`);--> statement-breakpoint
CREATE INDEX `membership_id_idx` ON `users` (`membershipId`);--> statement-breakpoint
CREATE INDEX `setup_token_idx` ON `users` (`setupTokenHash`);--> statement-breakpoint
CREATE INDEX `session_idx` ON `votes` (`sessionId`);--> statement-breakpoint
CREATE INDEX `createdBy_idx` ON `voting_sessions` (`createdById`);--> statement-breakpoint
CREATE INDEX `cca_meeting_idx` ON `ccc_appeals` (`meetingId`);--> statement-breakpoint
CREATE INDEX `cca_delegation_idx` ON `ccc_appeals` (`delegationId`);--> statement-breakpoint
CREATE INDEX `cca_status_idx` ON `ccc_appeals` (`status`);--> statement-breakpoint
CREATE INDEX `cccrpt_meeting_idx` ON `ccc_reports` (`meetingId`);--> statement-breakpoint
CREATE INDEX `cccrpt_type_idx` ON `ccc_reports` (`type`);--> statement-breakpoint
CREATE INDEX `cccrpt_status_idx` ON `ccc_reports` (`status`);--> statement-breakpoint
CREATE INDEX `cvc_submission_idx` ON `ccc_validation_checklist` (`submissionId`);--> statement-breakpoint
CREATE INDEX `cvc_meeting_idx` ON `ccc_validation_checklist` (`meetingId`);--> statement-breakpoint
CREATE INDEX `cvc_status_idx` ON `ccc_validation_checklist` (`overallStatus`);--> statement-breakpoint
CREATE INDEX `cs_meeting_idx` ON `credential_submissions` (`meetingId`);--> statement-breakpoint
CREATE INDEX `cs_delegation_idx` ON `credential_submissions` (`delegationId`);--> statement-breakpoint
CREATE INDEX `cs_status_idx` ON `credential_submissions` (`status`);--> statement-breakpoint
CREATE INDEX `vc_meeting_idx` ON `voting_cards` (`meetingId`);--> statement-breakpoint
CREATE INDEX `vc_delegation_idx` ON `voting_cards` (`delegationId`);--> statement-breakpoint
CREATE INDEX `vc_card_number_idx` ON `voting_cards` (`cardNumber`);--> statement-breakpoint
CREATE INDEX `vc_status_idx` ON `voting_cards` (`status`);--> statement-breakpoint
CREATE INDEX `ae_user_idx` ON `audit_events` (`userId`);--> statement-breakpoint
CREATE INDEX `ae_action_idx` ON `audit_events` (`action`);--> statement-breakpoint
CREATE INDEX `ae_entity_idx` ON `audit_events` (`entityType`,`entityId`);--> statement-breakpoint
CREATE INDEX `ae_category_idx` ON `audit_events` (`category`);--> statement-breakpoint
CREATE INDEX `ae_correlation_idx` ON `audit_events` (`correlationId`);--> statement-breakpoint
CREATE INDEX `ae_created_idx` ON `audit_events` (`createdAt`);--> statement-breakpoint
CREATE INDEX `ff_key_idx` ON `feature_flags` (`key`);--> statement-breakpoint
CREATE INDEX `ff_enabled_idx` ON `feature_flags` (`enabled`);--> statement-breakpoint
CREATE INDEX `ff_form_idx` ON `form_fields` (`formId`);--> statement-breakpoint
CREATE INDEX `ff_order_idx` ON `form_fields` (`formId`,`order`);--> statement-breakpoint
CREATE INDEX `fs_form_idx` ON `form_submissions` (`formId`);--> statement-breakpoint
CREATE INDEX `fs_submitted_idx` ON `form_submissions` (`submittedBy`);--> statement-breakpoint
CREATE INDEX `fs_entity_idx` ON `form_submissions` (`entityType`,`entityId`);--> statement-breakpoint
CREATE INDEX `fs_status_idx` ON `form_submissions` (`status`);--> statement-breakpoint
CREATE INDEX `ou_org_idx` ON `organizational_units` (`organizationId`);--> statement-breakpoint
CREATE INDEX `ou_parent_idx` ON `organizational_units` (`parentId`);--> statement-breakpoint
CREATE INDEX `ou_type_idx` ON `organizational_units` (`type`);--> statement-breakpoint
CREATE INDEX `ou_status_idx` ON `organizational_units` (`status`);--> statement-breakpoint
CREATE INDEX `rp_role_idx` ON `role_permissions` (`roleId`);--> statement-breakpoint
CREATE INDEX `rp_perm_idx` ON `role_permissions` (`permissionId`);--> statement-breakpoint
CREATE INDEX `ur_user_idx` ON `user_roles` (`userId`);--> statement-breakpoint
CREATE INDEX `ur_role_idx` ON `user_roles` (`roleId`);--> statement-breakpoint
CREATE INDEX `ur_scope_idx` ON `user_roles` (`scopeType`,`scopeId`);--> statement-breakpoint
CREATE INDEX `ur_active_idx` ON `user_roles` (`active`);--> statement-breakpoint
CREATE INDEX `wi_workflow_idx` ON `workflow_instances` (`workflowId`);--> statement-breakpoint
CREATE INDEX `wi_entity_idx` ON `workflow_instances` (`entityType`,`entityId`);--> statement-breakpoint
CREATE INDEX `wi_status_idx` ON `workflow_instances` (`status`);--> statement-breakpoint
CREATE INDEX `ws_workflow_idx` ON `workflow_stages` (`workflowId`);--> statement-breakpoint
CREATE INDEX `ws_order_idx` ON `workflow_stages` (`workflowId`,`order`);--> statement-breakpoint
CREATE INDEX `wt_instance_idx` ON `workflow_tasks` (`instanceId`);--> statement-breakpoint
CREATE INDEX `wt_assigned_idx` ON `workflow_tasks` (`assignedTo`);--> statement-breakpoint
CREATE INDEX `wt_status_idx` ON `workflow_tasks` (`status`);--> statement-breakpoint
CREATE INDEX `ac_pipeline_idx` ON `approval_chains` (`pipelineId`);--> statement-breakpoint
CREATE INDEX `ac_status_idx` ON `approval_chains` (`status`);--> statement-breakpoint
CREATE INDEX `fbi_field_idx` ON `form_builder_field_info` (`formFieldId`);--> statement-breakpoint
CREATE INDEX `fbi_type_idx` ON `form_builder_field_info` (`extendedType`);--> statement-breakpoint
CREATE INDEX `fp_form_idx` ON `form_pipelines` (`formId`);--> statement-breakpoint
CREATE INDEX `fp_workflow_idx` ON `form_pipelines` (`workflowId`);--> statement-breakpoint
CREATE INDEX `fp_status_idx` ON `form_pipelines` (`status`);--> statement-breakpoint
CREATE INDEX `ft_category_idx` ON `form_templates` (`category`);--> statement-breakpoint
CREATE INDEX `fvr_form_idx` ON `form_validation_rules` (`formId`);--> statement-breakpoint
CREATE INDEX `fvr_field_idx` ON `form_validation_rules` (`formFieldId`);--> statement-breakpoint
CREATE INDEX `fvr_type_idx` ON `form_validation_rules` (`type`);--> statement-breakpoint
CREATE INDEX `fv_form_idx` ON `form_versions` (`formId`);--> statement-breakpoint
CREATE INDEX `pi_pipeline_idx` ON `pipeline_instances` (`pipelineId`);--> statement-breakpoint
CREATE INDEX `pi_submission_idx` ON `pipeline_instances` (`formSubmissionId`);--> statement-breakpoint
CREATE INDEX `pi_status_idx` ON `pipeline_instances` (`status`);--> statement-breakpoint
CREATE INDEX `ga_document_idx` ON `governance_amendments` (`documentId`);--> statement-breakpoint
CREATE INDEX `ga_proposal_idx` ON `governance_amendments` (`proposalId`);--> statement-breakpoint
CREATE INDEX `ga_type_idx` ON `governance_amendments` (`type`);--> statement-breakpoint
CREATE INDEX `ga_status_idx` ON `governance_amendments` (`status`);--> statement-breakpoint
CREATE INDEX `gc_document_idx` ON `governance_clauses` (`documentId`);--> statement-breakpoint
CREATE INDEX `gc_clause_id_idx` ON `governance_clauses` (`clauseId`);--> statement-breakpoint
CREATE INDEX `gc_status_idx` ON `governance_clauses` (`status`);--> statement-breakpoint
CREATE INDEX `gc_effective_idx` ON `governance_clauses` (`effectiveFrom`,`effectiveUntil`);--> statement-breakpoint
CREATE INDEX `gdec_decision_id_idx` ON `governance_decisions` (`decisionId`);--> statement-breakpoint
CREATE INDEX `gdec_type_idx` ON `governance_decisions` (`type`);--> statement-breakpoint
CREATE INDEX `gdec_meeting_idx` ON `governance_decisions` (`meetingId`);--> statement-breakpoint
CREATE INDEX `gdec_decided_idx` ON `governance_decisions` (`decidedAt`);--> statement-breakpoint
CREATE INDEX `gd_type_idx` ON `governance_documents` (`type`);--> statement-breakpoint
CREATE INDEX `gd_status_idx` ON `governance_documents` (`status`);--> statement-breakpoint
CREATE INDEX `gd_version_idx` ON `governance_documents` (`version`);--> statement-breakpoint
CREATE INDEX `gd_effective_idx` ON `governance_documents` (`effectiveFrom`,`effectiveUntil`);--> statement-breakpoint
CREATE INDEX `gp_key_idx` ON `governance_parameters` (`key`);--> statement-breakpoint
CREATE INDEX `gp_category_idx` ON `governance_parameters` (`category`);--> statement-breakpoint
CREATE INDEX `gp_version_idx` ON `governance_parameters` (`governanceVersion`);--> statement-breakpoint
CREATE INDEX `gp_effective_idx` ON `governance_parameters` (`effectiveFrom`,`effectiveUntil`);--> statement-breakpoint
CREATE INDEX `gr_clause_idx` ON `governance_rules` (`clauseId`);--> statement-breakpoint
CREATE INDEX `gr_type_idx` ON `governance_rules` (`ruleType`);--> statement-breakpoint
CREATE INDEX `gr_key_idx` ON `governance_rules` (`ruleKey`);--> statement-breakpoint
CREATE INDEX `gr_status_idx` ON `governance_rules` (`status`);--> statement-breakpoint
CREATE INDEX `gr_effective_idx` ON `governance_rules` (`effectiveFrom`,`effectiveUntil`);--> statement-breakpoint
CREATE INDEX `gs_clause_idx` ON `governance_suspensions` (`clauseId`);--> statement-breakpoint
CREATE INDEX `gs_status_idx` ON `governance_suspensions` (`status`);--> statement-breakpoint
CREATE INDEX `gs_expires_idx` ON `governance_suspensions` (`expiresAt`);--> statement-breakpoint
CREATE INDEX `ai_session_idx` ON `agenda_items` (`sessionId`);--> statement-breakpoint
CREATE INDEX `ai_order_idx` ON `agenda_items` (`sessionId`,`order`);--> statement-breakpoint
CREATE INDEX `bl_election_idx` ON `ballots` (`electionId`);--> statement-breakpoint
CREATE INDEX `bl_voter_hash_idx` ON `ballots` (`voterHash`);--> statement-breakpoint
CREATE INDEX `cd_election_idx` ON `candidates` (`electionId`);--> statement-breakpoint
CREATE INDEX `cd_user_idx` ON `candidates` (`userId`);--> statement-breakpoint
CREATE INDEX `cd_status_idx` ON `candidates` (`status`);--> statement-breakpoint
CREATE INDEX `ed_election_idx` ON `election_disputes` (`electionId`);--> statement-breakpoint
CREATE INDEX `ed_status_idx` ON `election_disputes` (`status`);--> statement-breakpoint
CREATE INDEX `er_election_idx` ON `election_results` (`electionId`);--> statement-breakpoint
CREATE INDEX `el_org_idx` ON `elections` (`organizationId`);--> statement-breakpoint
CREATE INDEX `el_status_idx` ON `elections` (`status`);--> statement-breakpoint
CREATE INDEX `el_type_idx` ON `elections` (`type`);--> statement-breakpoint
CREATE INDEX `el_voting_start_idx` ON `elections` (`votingStart`);--> statement-breakpoint
CREATE INDEX `mt_session_idx` ON `motions` (`sessionId`);--> statement-breakpoint
CREATE INDEX `mt_agenda_idx` ON `motions` (`agendaItemId`);--> statement-breakpoint
CREATE INDEX `mt_status_idx` ON `motions` (`status`);--> statement-breakpoint
CREATE INDEX `mt_amendment_to_idx` ON `motions` (`amendmentTo`);--> statement-breakpoint
CREATE INDEX `ps_org_idx` ON `plenary_sessions` (`organizationId`);--> statement-breakpoint
CREATE INDEX `ps_status_idx` ON `plenary_sessions` (`status`);--> statement-breakpoint
CREATE INDEX `ps_scheduled_idx` ON `plenary_sessions` (`scheduledStart`);--> statement-breakpoint
CREATE INDEX `pv_session_idx` ON `plenary_votes` (`sessionId`);--> statement-breakpoint
CREATE INDEX `pv_motion_idx` ON `plenary_votes` (`motionId`);--> statement-breakpoint
CREATE INDEX `po_session_idx` ON `points_of_order` (`sessionId`);--> statement-breakpoint
CREATE INDEX `res_session_idx` ON `resolutions` (`sessionId`);--> statement-breakpoint
CREATE INDEX `res_motion_idx` ON `resolutions` (`motionId`);--> statement-breakpoint
CREATE INDEX `res_number_idx` ON `resolutions` (`number`);--> statement-breakpoint
CREATE INDEX `res_status_idx` ON `resolutions` (`status`);--> statement-breakpoint
CREATE INDEX `se_list_idx` ON `speaker_entries` (`listId`);--> statement-breakpoint
CREATE INDEX `se_user_idx` ON `speaker_entries` (`userId`);--> statement-breakpoint
CREATE INDEX `sl_session_idx` ON `speaker_lists` (`sessionId`);--> statement-breakpoint
CREATE INDEX `sl_motion_idx` ON `speaker_lists` (`motionId`);--> statement-breakpoint
CREATE INDEX `ak_user_idx` ON `api_keys` (`userId`);--> statement-breakpoint
CREATE INDEX `aul_key_idx` ON `api_usage_logs` (`apiKeyId`);--> statement-breakpoint
CREATE INDEX `cr_user_idx` ON `consent_records` (`userId`);--> statement-breakpoint
CREATE INDEX `cr_type_idx` ON `consent_records` (`consentType`);--> statement-breakpoint
CREATE INDEX `inst_name_idx` ON `institutions` (`name`);--> statement-breakpoint
CREATE INDEX `inst_city_idx` ON `institutions` (`city`);--> statement-breakpoint
CREATE INDEX `int_type_idx` ON `integrations` (`type`);--> statement-breakpoint
CREATE INDEX `mop_user_idx` ON `member_onboarding_progress` (`userId`);--> statement-breakpoint
CREATE INDEX `ma_user_idx` ON `membership_workflow_applications` (`userId`);--> statement-breakpoint
CREATE INDEX `ma_status_idx` ON `membership_workflow_applications` (`status`);--> statement-breakpoint
CREATE INDEX `ps_user_idx` ON `privacy_settings` (`userId`);--> statement-breakpoint
CREATE INDEX `sf_user_idx` ON `saved_filters` (`userId`);--> statement-breakpoint
CREATE INDEX `act_org_idx` ON `activities` (`organizationId`);--> statement-breakpoint
CREATE INDEX `act_status_idx` ON `activities` (`status`);--> statement-breakpoint
CREATE INDEX `act_type_idx` ON `activities` (`type`);--> statement-breakpoint
CREATE INDEX `act_start_idx` ON `activities` (`startDate`);--> statement-breakpoint
CREATE INDEX `ap_activity_idx` ON `activity_participants` (`activityId`);--> statement-breakpoint
CREATE INDEX `ap_user_idx` ON `activity_participants` (`userId`);--> statement-breakpoint
CREATE INDEX `ann_org_idx` ON `announcements` (`organizationId`);--> statement-breakpoint
CREATE INDEX `ann_type_idx` ON `announcements` (`type`);--> statement-breakpoint
CREATE INDEX `ann_status_idx` ON `announcements` (`status`);--> statement-breakpoint
CREATE INDEX `bcp_status_idx` ON `bylaw_change_proposals` (`status`);--> statement-breakpoint
CREATE INDEX `bcp_submitter_idx` ON `bylaw_change_proposals` (`submittedById`);--> statement-breakpoint
CREATE INDEX `cl_chapter_idx` ON `chapter_leadership` (`chapterId`);--> statement-breakpoint
CREATE INDEX `cl_user_idx` ON `chapter_leadership` (`userId`);--> statement-breakpoint
CREATE INDEX `ch_org_idx` ON `chapters` (`organizationId`);--> statement-breakpoint
CREATE INDEX `ch_type_idx` ON `chapters` (`type`);--> statement-breakpoint
CREATE INDEX `ch_status_idx` ON `chapters` (`status`);--> statement-breakpoint
CREATE INDEX `dv_doc_idx` ON `document_versions` (`documentId`);--> statement-breakpoint
CREATE INDEX `doc_org_idx` ON `org_documents` (`organizationId`);--> statement-breakpoint
CREATE INDEX `doc_type_idx` ON `org_documents` (`type`);--> statement-breakpoint
CREATE INDEX `doc_status_idx` ON `org_documents` (`status`);--> statement-breakpoint
CREATE INDEX `doc_vis_idx` ON `org_documents` (`visibility`);--> statement-breakpoint
CREATE INDEX `ed_event_idx` ON `event_delegates` (`eventId`);--> statement-breakpoint
CREATE INDEX `ed_user_idx` ON `event_delegates` (`userId`);--> statement-breakpoint
CREATE INDEX `ed_chapter_idx` ON `event_delegates` (`chapterId`);--> statement-breakpoint
CREATE INDEX `er_event_idx` ON `event_registrations` (`eventId`);--> statement-breakpoint
CREATE INDEX `er_user_idx` ON `event_registrations` (`userId`);--> statement-breakpoint
CREATE INDEX `evt_org_idx` ON `events` (`organizationId`);--> statement-breakpoint
CREATE INDEX `evt_type_idx` ON `events` (`type`);--> statement-breakpoint
CREATE INDEX `evt_status_idx` ON `events` (`status`);--> statement-breakpoint
CREATE INDEX `evt_start_idx` ON `events` (`startDate`);--> statement-breakpoint
CREATE INDEX `ec_user_idx` ON `expense_claims` (`userId`);--> statement-breakpoint
CREATE INDEX `ec_status_idx` ON `expense_claims` (`status`);--> statement-breakpoint
CREATE INDEX `ft_org_idx` ON `finance_transactions` (`organizationId`);--> statement-breakpoint
CREATE INDEX `ft_type_idx` ON `finance_transactions` (`type`);--> statement-breakpoint
CREATE INDEX `ft_status_idx` ON `finance_transactions` (`status`);--> statement-breakpoint
CREATE INDEX `ft_budget_idx` ON `finance_transactions` (`budgetId`);--> statement-breakpoint
CREATE INDEX `fc_org_idx` ON `funding_cycles` (`organizationId`);--> statement-breakpoint
CREATE INDEX `fc_fund_type_idx` ON `funding_cycles` (`fund_type`);--> statement-breakpoint
CREATE INDEX `fc_status_idx` ON `funding_cycles` (`status`);--> statement-breakpoint
CREATE INDEX `fp_cycle_idx` ON `funding_proposals` (`cycleId`);--> statement-breakpoint
CREATE INDEX `fp_submitter_idx` ON `funding_proposals` (`submittedById`);--> statement-breakpoint
CREATE INDEX `fp_status_idx` ON `funding_proposals` (`status`);--> statement-breakpoint
CREATE INDEX `gd_proposal_idx` ON `grant_disbursements` (`proposalId`);--> statement-breakpoint
CREATE INDEX `gd_status_idx` ON `grant_disbursements` (`status`);--> statement-breakpoint
CREATE INDEX `oc_event_idx` ON `nga_oc` (`eventId`);--> statement-breakpoint
CREATE INDEX `oc_user_idx` ON `nga_oc` (`userId`);--> statement-breakpoint
CREATE INDEX `nl_recipient_idx` ON `notification_log` (`recipientId`);--> statement-breakpoint
CREATE INDEX `nl_status_idx` ON `notification_log` (`status`);--> statement-breakpoint
CREATE INDEX `nl_channel_idx` ON `notification_log` (`channel`);--> statement-breakpoint
CREATE INDEX `proj_org_idx` ON `projects` (`organizationId`);--> statement-breakpoint
CREATE INDEX `proj_status_idx` ON `projects` (`status`);--> statement-breakpoint
CREATE INDEX `pa_status_idx` ON `publication_approvals` (`status`);--> statement-breakpoint
CREATE INDEX `si_entity_idx` ON `search_index` (`entityType`,`entityId`);--> statement-breakpoint
CREATE INDEX `si_org_idx` ON `search_index` (`organizationId`);--> statement-breakpoint
CREATE INDEX `si_vis_idx` ON `search_index` (`visibility`);--> statement-breakpoint
CREATE INDEX `si_title_idx` ON `search_index` (`title`);--> statement-breakpoint
CREATE INDEX `scm_user_idx` ON `sc_members` (`userId`);--> statement-breakpoint
CREATE INDEX `scm_sc_idx` ON `sc_members` (`standingCommittee`);--> statement-breakpoint
CREATE INDEX `task_proj_idx` ON `tasks` (`projectId`);--> statement-breakpoint
CREATE INDEX `task_assignee_idx` ON `tasks` (`assignedTo`);--> statement-breakpoint
CREATE INDEX `task_status_idx` ON `tasks` (`status`);--> statement-breakpoint
CREATE INDEX `ccc_meeting_idx` ON `ccc_members` (`meetingId`);--> statement-breakpoint
CREATE INDEX `ccc_user_idx` ON `ccc_members` (`userId`);--> statement-breakpoint
CREATE INDEX `cccr_meeting_idx` ON `ccc_reviews` (`meetingId`);--> statement-breakpoint
CREATE INDEX `cccr_delegation_idx` ON `ccc_reviews` (`delegationId`);--> statement-breakpoint
CREATE INDEX `cccr_status_idx` ON `ccc_reviews` (`status`);--> statement-breakpoint
CREATE INDEX `fincomm_meeting_idx` ON `financial_committee` (`meetingId`);--> statement-breakpoint
CREATE INDEX `nga_agenda_meeting_idx` ON `nga_agenda` (`meetingId`);--> statement-breakpoint
CREATE INDEX `nga_agenda_order_idx` ON `nga_agenda` (`meetingId`,`order`);--> statement-breakpoint
CREATE INDEX `ngad_meeting_idx` ON `nga_decisions` (`meetingId`);--> statement-breakpoint
CREATE INDEX `ngad_decision_id_idx` ON `nga_decisions` (`decisionId`);--> statement-breakpoint
CREATE INDEX `ndelegation_idx` ON `nga_delegates` (`delegationId`);--> statement-breakpoint
CREATE INDEX `ndelegate_meeting_idx` ON `nga_delegates` (`meetingId`);--> statement-breakpoint
CREATE INDEX `ndelegate_user_idx` ON `nga_delegates` (`userId`);--> statement-breakpoint
CREATE INDEX `nd_meeting_idx` ON `nga_delegations` (`meetingId`);--> statement-breakpoint
CREATE INDEX `nd_org_idx` ON `nga_delegations` (`organizationId`);--> statement-breakpoint
CREATE INDEX `nd_status_idx` ON `nga_delegations` (`status`);--> statement-breakpoint
CREATE INDEX `nga_status_idx` ON `nga_meetings` (`status`);--> statement-breakpoint
CREATE INDEX `nga_scheduled_idx` ON `nga_meetings` (`scheduledStart`);--> statement-breakpoint
CREATE INDEX `ngam_meeting_idx` ON `nga_minutes` (`meetingId`);--> statement-breakpoint
CREATE INDEX `ngam_status_idx` ON `nga_minutes` (`status`);--> statement-breakpoint
CREATE INDEX `rc_meeting_idx` ON `nga_roll_call` (`meetingId`);--> statement-breakpoint
CREATE INDEX `rc_delegation_idx` ON `nga_roll_call` (`delegationId`);--> statement-breakpoint
CREATE INDEX `sga_status_idx` ON `sga_meetings` (`status`);--> statement-breakpoint
CREATE INDEX `sga_scheduled_idx` ON `sga_meetings` (`scheduledStart`);--> statement-breakpoint
CREATE INDEX `vrc_meeting_idx` ON `voting_rights_calculations` (`meetingId`);--> statement-breakpoint
CREATE INDEX `vrc_delegation_idx` ON `voting_rights_calculations` (`delegationId`);--> statement-breakpoint
CREATE INDEX `ian_user_idx` ON `in_app_notifications` (`userId`);--> statement-breakpoint
CREATE INDEX `ian_read_idx` ON `in_app_notifications` (`userId`,`read`);--> statement-breakpoint
CREATE INDEX `ian_created_idx` ON `in_app_notifications` (`createdAt`);--> statement-breakpoint
CREATE INDEX `np_user_idx` ON `notification_preferences` (`userId`);--> statement-breakpoint
CREATE INDEX `nq_status_idx` ON `notification_queue` (`status`);--> statement-breakpoint
CREATE INDEX `nq_recipient_idx` ON `notification_queue` (`recipientId`);--> statement-breakpoint
CREATE INDEX `nq_scheduled_idx` ON `notification_queue` (`scheduledFor`);--> statement-breakpoint
CREATE INDEX `nq_priority_idx` ON `notification_queue` (`priority`);--> statement-breakpoint
CREATE INDEX `nt_key_idx` ON `notification_templates` (`key`);--> statement-breakpoint
CREATE INDEX `nt_type_idx` ON `notification_templates` (`type`);--> statement-breakpoint
CREATE INDEX `ad_org_idx` ON `application_definitions` (`organizationId`);--> statement-breakpoint
CREATE INDEX `as_def_idx` ON `application_submissions` (`definitionId`);--> statement-breakpoint
CREATE INDEX `as_applicant_idx` ON `application_submissions` (`applicantId`);--> statement-breakpoint
CREATE INDEX `as_status_idx` ON `application_submissions` (`status`);--> statement-breakpoint
CREATE INDEX `an_award_idx` ON `award_nominations` (`awardId`);--> statement-breakpoint
CREATE INDEX `an_nominee_idx` ON `award_nominations` (`nomineeId`);--> statement-breakpoint
CREATE INDEX `aw_org_idx` ON `awards` (`organizationId`);--> statement-breakpoint
CREATE INDEX `cm_committee_idx` ON `committee_memberships` (`committeeId`);--> statement-breakpoint
CREATE INDEX `cm_user_idx` ON `committee_memberships` (`userId`);--> statement-breakpoint
CREATE INDEX `ej_org_idx` ON `export_jobs` (`organizationId`);--> statement-breakpoint
CREATE INDEX `ij_org_idx` ON `import_jobs` (`organizationId`);--> statement-breakpoint
CREATE INDEX `ij_status_idx` ON `import_jobs` (`status`);--> statement-breakpoint
CREATE INDEX `mtg_org_idx` ON `meetings` (`organizationId`);--> statement-breakpoint
CREATE INDEX `mtg_status_idx` ON `meetings` (`status`);--> statement-breakpoint
CREATE INDEX `ms_user_idx` ON `member_skills` (`userId`);--> statement-breakpoint
CREATE INDEX `tc_org_idx` ON `training_courses` (`organizationId`);--> statement-breakpoint
CREATE INDEX `te_course_idx` ON `training_enrollments` (`courseId`);--> statement-breakpoint
CREATE INDEX `te_user_idx` ON `training_enrollments` (`userId`);--> statement-breakpoint
CREATE INDEX `vo_org_idx` ON `volunteer_opportunities` (`organizationId`);--> statement-breakpoint
CREATE INDEX `vs_opp_idx` ON `volunteer_signups` (`opportunityId`);--> statement-breakpoint
CREATE INDEX `vs_user_idx` ON `volunteer_signups` (`userId`);--> statement-breakpoint
CREATE INDEX `mt_user_idx` ON `membership_terminations` (`userId`);--> statement-breakpoint
CREATE INDEX `mt_org_idx` ON `membership_terminations` (`organizationId`);--> statement-breakpoint
CREATE INDEX `mt_status_idx` ON `membership_terminations` (`status`);--> statement-breakpoint
CREATE INDEX `mt_type_idx` ON `membership_terminations` (`type`);--> statement-breakpoint
CREATE INDEX `od_org_idx` ON `oath_definitions` (`organizationId`);--> statement-breakpoint
CREATE INDEX `od_status_idx` ON `oath_definitions` (`status`);--> statement-breakpoint
CREATE INDEX `or_user_idx` ON `oath_records` (`userId`);--> statement-breakpoint
CREATE INDEX `or_oath_idx` ON `oath_records` (`oathDefinitionId`);--> statement-breakpoint
CREATE INDEX `or_meeting_idx` ON `oath_records` (`meetingId`);--> statement-breakpoint
CREATE INDEX `or_status_idx` ON `oath_records` (`status`);--> statement-breakpoint
CREATE INDEX `pva_meeting_idx` ON `proxy_voting_authorizations` (`meetingId`);--> statement-breakpoint
CREATE INDEX `pva_granter_idx` ON `proxy_voting_authorizations` (`granterId`);--> statement-breakpoint
CREATE INDEX `pva_recipient_idx` ON `proxy_voting_authorizations` (`recipientId`);--> statement-breakpoint
CREATE INDEX `pva_status_idx` ON `proxy_voting_authorizations` (`status`);--> statement-breakpoint
CREATE INDEX `dc_org_idx` ON `disciplinary_cases` (`organizationId`);--> statement-breakpoint
CREATE INDEX `dc_status_idx` ON `disciplinary_cases` (`status`);--> statement-breakpoint
CREATE INDEX `dc_respondent_idx` ON `disciplinary_cases` (`respondentId`);--> statement-breakpoint
CREATE INDEX `fb_org_idx` ON `feedback_items` (`organizationId`);--> statement-breakpoint
CREATE INDEX `fb_type_idx` ON `feedback_items` (`type`);--> statement-breakpoint
CREATE INDEX `fb_status_idx` ON `feedback_items` (`status`);--> statement-breakpoint
CREATE INDEX `fb_priority_idx` ON `feedback_items` (`priority`);--> statement-breakpoint
CREATE INDEX `imp_admin_idx` ON `impersonation_sessions` (`administratorId`);--> statement-breakpoint
CREATE INDEX `imp_target_idx` ON `impersonation_sessions` (`targetUserId`);--> statement-breakpoint
CREATE INDEX `imp_status_idx` ON `impersonation_sessions` (`status`);--> statement-breakpoint
CREATE INDEX `inv_org_idx` ON `inventory_items` (`organizationId`);--> statement-breakpoint
CREATE INDEX `inv_status_idx` ON `inventory_items` (`status`);--> statement-breakpoint
CREATE INDEX `inv_category_idx` ON `inventory_items` (`category`);--> statement-breakpoint
CREATE INDEX `it_item_idx` ON `inventory_transactions` (`itemId`);--> statement-breakpoint
CREATE INDEX `mfa_user_idx` ON `mfa_settings` (`userId`);--> statement-breakpoint
CREATE INDEX `mfa_ver_user_idx` ON `mfa_verifications` (`userId`);--> statement-breakpoint
CREATE INDEX `si_org_idx` ON `safeguarding_incidents` (`organizationId`);--> statement-breakpoint
CREATE INDEX `si_status_idx` ON `safeguarding_incidents` (`status`);--> statement-breakpoint
CREATE INDEX `si_category_idx` ON `safeguarding_incidents` (`category`);--> statement-breakpoint
CREATE INDEX `tc_ticket_idx` ON `ticket_comments` (`ticketId`);--> statement-breakpoint
CREATE INDEX `tk_org_idx` ON `tickets` (`organizationId`);--> statement-breakpoint
CREATE INDEX `tk_status_idx` ON `tickets` (`status`);--> statement-breakpoint
CREATE INDEX `tk_priority_idx` ON `tickets` (`priority`);--> statement-breakpoint
CREATE INDEX `tk_assignee_idx` ON `tickets` (`assignedTo`);--> statement-breakpoint
CREATE INDEX `tr_locale_idx` ON `translations` (`locale`);--> statement-breakpoint
CREATE INDEX `tr_namespace_idx` ON `translations` (`namespace`);--> statement-breakpoint
CREATE INDEX `tr_org_idx` ON `travel_requests` (`organizationId`);--> statement-breakpoint
CREATE INDEX `tr_requester_idx` ON `travel_requests` (`requesterId`);--> statement-breakpoint
CREATE INDEX `tr_status_idx` ON `travel_requests` (`status`);--> statement-breakpoint
CREATE INDEX `inv_org_idx` ON `invoices` (`organizationId`);--> statement-breakpoint
CREATE INDEX `os_org_idx` ON `onboarding_steps` (`organizationId`);--> statement-breakpoint
CREATE INDEX `oa_org_idx` ON `organization_admins` (`organizationId`);--> statement-breakpoint
CREATE INDEX `oa_user_idx` ON `organization_admins` (`userId`);--> statement-breakpoint
CREATE INDEX `org_slug_idx` ON `saas_organizations` (`slug`);--> statement-breakpoint
CREATE INDEX `org_status_idx` ON `saas_organizations` (`status`);--> statement-breakpoint
CREATE INDEX `plan_slug_idx` ON `subscription_plans` (`slug`);