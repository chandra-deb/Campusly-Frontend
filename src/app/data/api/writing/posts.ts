import type * as W from '@/app/data/models/writing';
import * as M from '@/app/data/models/writing';
import { writingCall as call, writingVoid, writingQuery as query, writingId as id } from './client';

export const getWritingConfig = (): Promise<W.WritingConfig> => call('/writing/config', 'GET', M.mapWritingConfig);
export const getWritingState = (): Promise<W.WritingState> => call('/me/writing-state', 'GET', M.mapWritingState);
export const getWritingActivities = (params?: W.PageParams): Promise<W.Page<W.EligibleActivity>> => call(`/me/writing-activities${query(params)}`, 'GET', M.mapPage(M.mapEligibleActivity));
export const createPost = (data: W.CreatePostRequest = {}): Promise<W.OwnerPostDetail> => call('/posts', 'POST', M.mapOwnerPostDetail, data);
export const updatePost = (postId: number, data: W.UpdatePostRequest): Promise<W.OwnerPostDetail> => call(`/posts/${id(postId)}`, 'PATCH', M.mapOwnerPostDetail, data);
export const publishPost = (postId: number, data: W.PublishPostRequest): Promise<W.OwnerPostDetail> => call(`/posts/${id(postId)}/publish`, 'POST', M.mapOwnerPostDetail, data);
export const deletePost = (postId: number): Promise<void> => writingVoid(`/posts/${id(postId)}`, 'DELETE');
export const getPosts = (params?: W.PageParams): Promise<W.Page<W.PublicPostSummary>> => call(`/posts${query(params)}`, 'GET', M.mapPage(M.mapPublicPostSummary));
export const getPost = (postId: number): Promise<W.PublicPostDetail> => call(`/posts/${id(postId)}`, 'GET', M.mapPublicPostDetail);
export const getMyPosts = (params?: W.MyPostsParams): Promise<W.Page<W.OwnerPostDetail>> => call(`/me/posts${query(params)}`, 'GET', M.mapPage(M.mapOwnerPostDetail));
export const getMyPost = (postId: number): Promise<W.OwnerPostDetail> => call(`/me/posts/${id(postId)}`, 'GET', M.mapOwnerPostDetail);
export const getWritingProfile = (studentId: number): Promise<W.WritingProfile> => call(`/students/${id(studentId)}/writing-profile`, 'GET', M.mapWritingProfile);
export const getStudentPosts = (studentId: number, params?: W.PageParams): Promise<W.Page<W.PublicPostSummary>> => call(`/students/${id(studentId)}/posts${query(params)}`, 'GET', M.mapPage(M.mapPublicPostSummary));
export const getActivityPosts = (activityId: number, params?: W.PageParams): Promise<W.Page<W.PublicPostSummary>> => call(`/activities/${id(activityId)}/posts${query(params)}`, 'GET', M.mapPage(M.mapPublicPostSummary));
